// Prazos escolhidos pelo dev, sem decisão de produto registrada: o dono pode ajustar aqui.
// Notificação guarda texto com valor e título da transação; 90 dias cobre a tela de histórico.
export const NOTIFICATION_RETENTION_DAYS = 90;
// O front chama register() a cada sessão logada e o SDK dispara onRegistered a cada chamada, o que
// renova last_seen_at; quem some do app por este prazo é removido e volta a registrar ao reabrir.
export const DEVICE_STALE_DAYS = 90;
