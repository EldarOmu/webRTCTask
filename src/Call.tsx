import VideoTile from "./VideoTile";
import type { CallApi } from "./useCall";
import type { CallStatus } from "./types";

interface CallProps {
  call: CallApi;
}

const STATUS_TEXT: Record<CallStatus, string> = {
  idle: "",
  starting: "Включаем камеру и подключаемся…",
  waiting: "Ждём собеседника. Пусть он откроет эту страницу и нажмёт «Подключиться».",
  connecting: "Собеседник найден, соединяемся…",
  connected: "",
  "peer-left": "Собеседник вышел. Можно дождаться, пока подключится новый.",
  closed: "Связь с сервером потеряна.",
  failed: "Соединение не установилось.",
};

function Call({ call }: CallProps) {
  const { status, error, localStream, remoteStream, micOn, cameraOn } = call;
  const showOverlay = status !== "connected" || !remoteStream;

  return (
    <section className="call">
      <div className="stage">
        <VideoTile stream={remoteStream} className="remote" label="Собеседник" />
        <VideoTile stream={localStream} className="local" muted label="Вы" />

        {showOverlay && (
          <div className="overlay" role="status">
            <p>{STATUS_TEXT[status]}</p>
            {error && <p className="overlay-error">{error}</p>}
            {status === "closed" && (
              <button type="button" onClick={call.reconnect}>
                Подключиться снова
              </button>
            )}
          </div>
        )}
      </div>

      <div className="controls">
        <button type="button" className="secondary" onClick={call.toggleMic}>
          {micOn ? "Выключить микрофон" : "Включить микрофон"}
        </button>
        <button type="button" className="secondary" onClick={call.toggleCamera}>
          {cameraOn ? "Выключить камеру" : "Включить камеру"}
        </button>
        <button type="button" className="danger" onClick={call.hangUp}>
          Завершить
        </button>
      </div>
    </section>
  );
}

export default Call;
