/** US-39 : un toucher sur l'onglet déjà ouvert (la maison sur l'accueil) prévient l'écran, qui remonte et recharge. */
type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();

export function emitTabReselect(tab: string) {
  listeners.get(tab)?.forEach((l) => l());
}

export function onTabReselect(tab: string, listener: Listener): () => void {
  const set = listeners.get(tab) ?? new Set<Listener>();
  set.add(listener);
  listeners.set(tab, set);
  return () => set.delete(listener);
}
