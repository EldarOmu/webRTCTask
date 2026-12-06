// Сообщения, которыми клиенты обмениваются через signaling-сервер.
// Сервер пересылает всё второму участнику как есть, а сам присылает только peer-left.

export type SignalMessage =
  // hello: «я здесь». id нужен, чтобы выбрать, кто из двоих отправит offer.
  | { type: "hello"; id: string; reply?: boolean }
  | { type: "offer"; sdp: string }
  | { type: "answer"; sdp: string }
  | { type: "candidate"; candidate: RTCIceCandidateInit }
  | { type: "peer-left" };

export type CallStatus =
  | "idle" // главная страница, звонок не начат
  | "starting" // включаем камеру и подключаемся к серверу
  | "waiting" // на сервере, собеседника ещё нет
  | "connecting" // собеседник найден, настраиваем соединение
  | "connected" // идёт видеосвязь
  | "peer-left" // собеседник вышел
  | "closed" // сервер закрыл соединение
  | "failed"; // не удалось установить WebRTC-соединение

// Проверяем сообщение вручную: данные из сети нельзя считать типизированными.
export function parseSignalMessage(raw: string): SignalMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) {
    return null;
  }

  const message = data as Record<string, unknown>;

  switch (message.type) {
    case "peer-left":
      return { type: "peer-left" };
    case "hello":
      return typeof message.id === "string"
        ? { type: "hello", id: message.id, reply: message.reply === true }
        : null;
    case "offer":
    case "answer":
      return typeof message.sdp === "string" ? { type: message.type, sdp: message.sdp } : null;
    case "candidate":
      return typeof message.candidate === "object" && message.candidate !== null
        ? { type: "candidate", candidate: message.candidate as RTCIceCandidateInit }
        : null;
    default:
      return null;
  }
}
