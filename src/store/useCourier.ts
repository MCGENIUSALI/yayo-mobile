import { router } from 'expo-router';
import { currentAccount } from '@/domain/auth';
import { cashDue, missionStage, pickupLine, sortMissions } from '@/domain/courier';
import type { Photo } from '@/domain/seller';
import { activeCourierSpace, courierMissions } from '@/domain/state';
import type { IncidentReason, Order } from '@/domain/types';
import { isServerMode } from '@/lib/supabase';
import { useToast } from '@/ui/Feedback';
import { haptic } from '@/ui/Pressable';
import { useStore } from './AppStore';
import { uploadIncidentPhoto } from './serverCourier';
import { courierAccept, courierArrive, courierCollect, courierConfirmDelivery, courierDecline, courierReportIncident, type OrderWrite } from './serverOrders';

/** Signed-in courier: account, courier space (once L1 is saved), missions and cash to pay back. */
export function useCourier() {
  const store = useStore();
  const { state } = store;
  const account = currentAccount(state.auth);
  const space = activeCourierSpace(state);
  const missions = sortMissions(courierMissions(state, space?.status === 'verified' ? space.accountId : undefined));
  const due = cashDue(missions, space?.remittances ?? []);
  /** Pick-up address: the shop's address read from the server, or the seller's V1 address when the shop uses the seller app. */
  const pickup = (o: Order) => o.pickupAddress ?? pickupLine(o, Object.values(state.seller).find((s) => s.shopId === o.shopId)?.profile.pickupAddress);
  return { ...store, account, space, missions, due, pickup };
}

export type MissionStep =
  | { type: 'courier.accept' }
  | { type: 'courier.decline' }
  | { type: 'courier.collect'; code: string }
  | { type: 'courier.arrive' }
  | { type: 'courier.confirm_delivery'; code: string }
  | { type: 'courier.report_incident'; reason: IncidentReason; photo: Photo };

/**
 * Server mode (L4 à L9): each step goes through the base, which checks the rule
 * (codes, order of the steps), then the missions are read again. The screen
 * waits for the answer. Demo: the screens dispatch to the order machine.
 */
export function useMissionSteps() {
  const { server, state } = useStore();
  const me = state.auth.session?.accountId;
  return {
    server: isServerMode(),
    run: async (order: Order, step: MissionStep): Promise<OrderWrite> => {
      const id = order.serverId;
      if (!id || !me)
        return {
          ok: false,
          code: 'NOT_FOUND',
          message: 'Mission introuvable.',
        };
      let r: OrderWrite;
      switch (step.type) {
        case 'courier.accept':
          r = await courierAccept(id);
          break;
        case 'courier.decline':
          r = await courierDecline(id);
          break;
        case 'courier.collect':
          r = await courierCollect(id, step.code);
          break;
        case 'courier.arrive':
          r = await courierArrive(id);
          break;
        case 'courier.confirm_delivery':
          r = await courierConfirmDelivery(id, step.code);
          break;
        case 'courier.report_incident': {
          const path = await uploadIncidentPhoto(me, id, step.photo);
          r = typeof path === 'string' ? await courierReportIncident(id, step.reason, path) : path;
          break;
        }
      }
      await server.reloadOrders();
      return r;
    },
  };
}

/** Opens a mission on the screen of its current step (L5/L6, L7, L8). */
export function openMission(o: Order) {
  const stage = missionStage(o);
  if (stage === 'handover') router.push({ pathname: '/livreur/remise/[id]', params: { id: o.id } });
  else if (stage === 'delivered') router.push({ pathname: '/livreur/livree/[id]', params: { id: o.id } });
  else router.push({ pathname: '/livreur/mission/[id]', params: { id: o.id } });
}

/** L4 / L13 proposal cards: accept opens the mission, decline hands it to another courier. */
export function useProposalActions() {
  const { dispatch } = useStore();
  const steps = useMissionSteps();
  const toast = useToast();
  return {
    accept: async (o: Order) => {
      if (steps.server) {
        const r = await steps.run(o, { type: 'courier.accept' });
        if (!r.ok) {
          haptic('warning');
          toast(r.message, 'danger');
          return;
        }
      } else
        dispatch({
          type: 'courier/orderEvent',
          orderId: o.id,
          event: { type: 'courier.accept' },
        });
      haptic('success');
      router.push({ pathname: '/livreur/mission/[id]', params: { id: o.id } });
    },
    decline: async (o: Order) => {
      if (steps.server) {
        const r = await steps.run(o, { type: 'courier.decline' });
        if (!r.ok) {
          haptic('warning');
          toast(r.message, 'danger');
          return;
        }
      } else dispatch({ type: 'courier/decline', orderId: o.id });
      toast('Mission refusée : elle est proposée à un autre livreur.');
    },
  };
}
