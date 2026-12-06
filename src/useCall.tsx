import { useEffect, useRef, useState } from "react";
import { parseSignalMessage, type CallStatus, type SignalMessage } from "./types";

// Адрес signaling-сервера можно переопределить в файле .env: VITE_SIGNALING_URL.
const SIGNALING_URL: string = import.meta.env.VITE_SIGNALING_URL ?? "wss://inai-col3.fishrungames.com/signaling/";

// STUN помогает узнать внешний адрес. TURN-сервера нет, поэтому через очень строгие сети связь может не пройти.
const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

function describeMediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") {
    return "Доступ к камере и микрофону запрещён. Разрешите его в настройках браузера и попробуйте снова.";
  }
  if (name === "NotFoundError") {
    return "Камера или микрофон не найдены.";
  }
  if (name === "NotReadableError") {
    return "Камера или микрофон заняты другой программой.";
  }
  return "Не удалось включить камеру и микрофон.";
}

// Хук ведёт весь звонок: камера, соединение с signaling-сервером и RTCPeerConnection.
export function useCall() {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState("");
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micOn, setMicOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(true);

  const myId = useRef(crypto.randomUUID());
  const socketRef = useRef<WebSocket | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const peerIdRef = useRef<string | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  // ICE-кандидаты могут прийти раньше offer или answer, их нужно придержать
  const pendingCandidates = useRef<RTCIceCandidateInit[]>([]);

  function send(message: SignalMessage): void {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(message));
    }
  }

  function closePeer(): void {
    peerRef.current?.close();
    peerRef.current = null;
    pendingCandidates.current = [];
    setRemoteStream(null);
  }

  // Создаём RTCPeerConnection и добавляем в него свои дорожки (видео и звук).
  function ensurePeer(): RTCPeerConnection {
    if (peerRef.current) {
      return peerRef.current;
    }

    const peer = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    peerRef.current = peer;

    localRef.current?.getTracks().forEach((track) => peer.addTrack(track, localRef.current as MediaStream));

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        send({ type: "candidate", candidate: event.candidate.toJSON() });
      }
    };

    peer.ontrack = (event) => {
      setRemoteStream(event.streams[0] ?? null);
    };

    peer.onconnectionstatechange = () => {
      if (peerRef.current !== peer) {
        return;
      }
      if (peer.connectionState === "connected") {
        setStatus("connected");
        setError("");
      } else if (peer.connectionState === "failed") {
        setStatus("failed");
        setError("Не удалось установить прямое соединение. Возможно, мешает сеть: для таких случаев нужен TURN-сервер.");
      }
    };

    return peer;
  }

  async function flushCandidates(peer: RTCPeerConnection): Promise<void> {
    const queued = pendingCandidates.current;
    pendingCandidates.current = [];
    for (const candidate of queued) {
      await peer.addIceCandidate(candidate).catch(() => undefined);
    }
  }

  async function startOffer(): Promise<void> {
    const peer = ensurePeer();
    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    send({ type: "offer", sdp: offer.sdp ?? "" });
  }

  async function handleSignal(message: SignalMessage): Promise<void> {
    switch (message.type) {
      case "peer-left":
        closePeer();
        peerIdRef.current = null;
        setStatus("peer-left");
        break;

      case "hello": {
        // Этого собеседника мы уже знаем: ничего не делаем.
        if (peerIdRef.current === message.id) {
          break;
        }
        // Пришёл другой человек: старое соединение больше не нужно.
        if (peerIdRef.current !== null) {
          closePeer();
        }
        peerIdRef.current = message.id;
        setStatus("connecting");
        // Отвечаем своим hello, чтобы собеседник тоже узнал наш id (на ответ уже не отвечаем).
        if (!message.reply) {
          send({ type: "hello", id: myId.current, reply: true });
        }
        // Звонит тот, у кого id меньше. У второго участника правило даёт противоположный результат.
        if (myId.current < message.id) {
          await startOffer();
        }
        break;
      }

      case "offer": {
        const peer = ensurePeer();
        await peer.setRemoteDescription({ type: "offer", sdp: message.sdp });
        await flushCandidates(peer);
        const answer = await peer.createAnswer();
        await peer.setLocalDescription(answer);
        send({ type: "answer", sdp: answer.sdp ?? "" });
        break;
      }

      case "answer": {
        const peer = peerRef.current;
        if (peer) {
          await peer.setRemoteDescription({ type: "answer", sdp: message.sdp });
          await flushCandidates(peer);
        }
        break;
      }

      case "candidate": {
        const peer = peerRef.current;
        if (peer && peer.remoteDescription) {
          await peer.addIceCandidate(message.candidate).catch(() => undefined);
        } else {
          pendingCandidates.current.push(message.candidate);
        }
        break;
      }
    }
  }

  function openSocket(): void {
    setError("");
    setStatus("starting");

    const socket = new WebSocket(SIGNALING_URL);
    socketRef.current = socket;
    let opened = false;

    socket.onopen = () => {
      opened = true;
      setStatus("waiting");
      send({ type: "hello", id: myId.current });
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      const message = parseSignalMessage(String(event.data));
      if (!message) {
        return;
      }
      handleSignal(message).catch(() => {
        setStatus("failed");
        setError("Не удалось согласовать соединение с собеседником.");
      });
    };

    socket.onclose = () => {
      // Закрылось соединение, которое мы сами заменили или закрыли кнопкой «Завершить».
      if (socketRef.current !== socket) {
        return;
      }
      socketRef.current = null;
      closePeer();
      peerIdRef.current = null;
      setStatus("closed");
      setError(
        opened
          ? "Сервер закрыл соединение. Если вы не нажимали «Завершить», возможно, подключился третий участник."
          : "Не удалось подключиться к signaling-серверу.",
      );
    };
  }

  async function start(): Promise<void> {
    setError("");
    setStatus("starting");

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("idle");
      setError("Браузер не даёт доступ к камере. Откройте сайт по https.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localRef.current = stream;
      setLocalStream(stream);
      setMicOn(true);
      setCameraOn(true);
    } catch (e) {
      setStatus("idle");
      setError(describeMediaError(e));
      return;
    }

    openSocket();
  }

  // После обрыва связи с сервером камера остаётся включённой, достаточно подключиться заново.
  function reconnect(): void {
    openSocket();
  }

  function hangUp(): void {
    const socket = socketRef.current;
    socketRef.current = null;
    socket?.close();

    closePeer();
    peerIdRef.current = null;

    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    setLocalStream(null);

    setError("");
    setStatus("idle");
  }

  function toggleMic(): void {
    const next = !micOn;
    localRef.current?.getAudioTracks().forEach((track) => (track.enabled = next));
    setMicOn(next);
  }

  function toggleCamera(): void {
    const next = !cameraOn;
    localRef.current?.getVideoTracks().forEach((track) => (track.enabled = next));
    setCameraOn(next);
  }

  // Если компонент убирают со страницы, освобождаем камеру и закрываем соединения.
  useEffect(() => {
    return () => {
      const socket = socketRef.current;
      socketRef.current = null;
      socket?.close();
      peerRef.current?.close();
      localRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  return { status, error, localStream, remoteStream, micOn, cameraOn, start, reconnect, hangUp, toggleMic, toggleCamera };
}

export type CallApi = ReturnType<typeof useCall>;
