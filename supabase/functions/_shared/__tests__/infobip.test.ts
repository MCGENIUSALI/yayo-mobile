import { infobipDestination, infobipRequest, otpText, readInfobipResponse } from '../infobip';

describe('SMS de connexion par Infobip', () => {
  it('n’envoie qu’aux numéros mobiles congolais, au format Infobip', () => {
    expect(infobipDestination('+243812345678')).toBe('243812345678');
    expect(infobipDestination('243 97 123 4567')).toBe('243971234567');
    expect(infobipDestination('+33612345678')).toBeNull();
    expect(infobipDestination('+24381234567')).toBeNull();
    expect(infobipDestination('')).toBeNull();
  });

  it('tient le code dans un seul SMS', () => {
    const t = otpText('123456');
    expect(t).toContain('123456');
    expect(t.length).toBeLessThanOrEqual(160);
  });

  it('appelle /sms/3/messages avec la clé et l’expéditeur', () => {
    const { url, init } = infobipRequest({ baseUrl: 'abcd.api.infobip.com/', apiKey: 'k', sender: 'YAYO' }, '243812345678', 'x');
    expect(url).toBe('https://abcd.api.infobip.com/sms/3/messages');
    expect((init.headers as Record<string, string>).Authorization).toBe('App k');
    expect(JSON.parse(init.body as string)).toEqual({
      messages: [{ sender: 'YAYO', destinations: [{ to: '243812345678' }], content: { text: 'x' } }],
    });
  });

  it('distingue un SMS accepté d’un SMS refusé', () => {
    expect(readInfobipResponse(200, { messages: [{ messageId: 'm1', status: { groupName: 'PENDING', name: 'PENDING_ACCEPTED' } }] })).toEqual({ ok: true, messageId: 'm1' });
    expect(readInfobipResponse(200, { messages: [{ status: { groupName: 'REJECTED', name: 'REJECTED_SENDER' } }] }).ok).toBe(false);
    const e = readInfobipResponse(401, { requestError: { serviceException: { messageId: 'UNAUTHORIZED', text: 'Invalid login details' } } });
    expect(e).toEqual({ ok: false, reason: 'Infobip HTTP 401 : Invalid login details' });
  });
});
