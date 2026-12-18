import { useCallback, useEffect, useRef, useState } from 'react';
import { startAriaSession } from '../api/aria';

const WORKER_CONNECT_TIMEOUT_MS = 35000;

export default function useAriaCall(setMessage) {
  const [callState, setCallState] = useState('idle');
  const [playbackBlocked, setPlaybackBlocked] = useState(false);
  const roomRef = useRef(null);
  const requestRef = useRef(null);
  const audioRef = useRef(null);
  const timers = useRef([]);
  const attempt = useRef(0);

  const disconnect = useCallback(() => {
    attempt.current += 1;
    requestRef.current?.abort();
    requestRef.current = null;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const room = roomRef.current;
    roomRef.current = null;
    if (room) void room.disconnect();
    if (audioRef.current) audioRef.current.replaceChildren();
  }, []);

  const endCall = useCallback((reason = 'Call ended.') => {
    disconnect();
    setCallState('idle');
    setPlaybackBlocked(false);
    setMessage(reason);
  }, [disconnect, setMessage]);

  useEffect(() => () => disconnect(), [disconnect]);

  async function call(dial) {
    if (dial !== '1800' || roomRef.current || callState !== 'idle') return;
    const current = ++attempt.current;
    setCallState('connecting');
    setMessage('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone unavailable');
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      microphone.getTracks().forEach((track) => track.stop());
      if (attempt.current !== current) return;
      const { Room, RoomEvent, Track } = await import('livekit-client');
      if (attempt.current !== current) return;
      const controller = new AbortController();
      requestRef.current = controller;
      let session;
      try {
        session = await startAriaSession(controller.signal);
      } finally {
        if (requestRef.current === controller) requestRef.current = null;
      }
      if (attempt.current !== current) return;
      const room = new Room();
      roomRef.current = room;
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== Track.Kind.Audio || attempt.current !== current || !audioRef.current) return;
        const element = track.attach();
        element.autoplay = true;
        audioRef.current.appendChild(element);
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => track.detach().forEach((element) => element.remove()));
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => { if (attempt.current === current) setPlaybackBlocked(!room.canPlaybackAudio); });
      room.on(RoomEvent.ParticipantConnected, () => {
        if (attempt.current === current) setCallState('connected');
      });
      room.on(RoomEvent.Disconnected, () => {
        if (attempt.current === current) endCall('Call ended. You can continue with the text options.');
      });
      timers.current.push(setTimeout(() => endCall('Call time limit reached.'), session.seconds * 1000));
      timers.current.push(setTimeout(() => {
        if (attempt.current === current && !room.remoteParticipants.size) endCall('Voice worker did not connect. Try again or use text support.');
      }, WORKER_CONNECT_TIMEOUT_MS));
      await room.connect(session.url, session.token);
      if (attempt.current !== current) { await room.disconnect(); return; }
      await room.localParticipant.setMicrophoneEnabled(true);
      if (attempt.current !== current) { await room.disconnect(); return; }
      if (room.remoteParticipants.size) setCallState('connected');
      setPlaybackBlocked(!room.canPlaybackAudio);
    } catch (error) {
      if (attempt.current === current) endCall(error.response?.data?.message || 'Could not start voice. Check microphone access and the local worker.');
    }
  }

  async function enableAudio() {
    try {
      await roomRef.current?.startAudio();
      setPlaybackBlocked(false);
    } catch {
      setMessage('Audio playback is blocked by your browser.');
    }
  }

  return { callState, playbackBlocked, audioRef, call, endCall, enableAudio };
}
