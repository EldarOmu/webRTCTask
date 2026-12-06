import Call from "./Call";
import { useCall } from "./useCall";

function App() {
  const call = useCall();

  return (
    <main>
      <h1>Видеособеседование 1 на 1</h1>

      {call.status === "idle" ? (
        <section className="card">
          <p>
            Откройте эту страницу у себя и у собеседника, затем оба нажмите «Подключиться». Браузер спросит доступ к
            камере и микрофону.
          </p>
          <p className="hint">К звонку могут быть подключены только двое. Если зайдёт третий, первого отключат.</p>

          {call.error && (
            <p className="error" role="alert">
              {call.error}
            </p>
          )}

          <button type="button" onClick={call.start}>
            Подключиться
          </button>
        </section>
      ) : (
        <Call call={call} />
      )}
    </main>
  );
}

export default App;
