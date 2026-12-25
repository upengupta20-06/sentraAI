import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useQueryClient } from "@tanstack/react-query";

const LIVE_KEYS = [["complaints"], ["board"], ["overview"], ["analytics"], ["complaint"]];

// Keeps every open screen in step with what the rest of the team does.
export function useLiveUpdates({ onNotification }) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  const handler = useRef(onNotification);
  useEffect(() => {
    handler.current = onNotification;
  });

  useEffect(() => {
    const socket = io({ transports: ["websocket", "polling"] });
    let timer = null;
    const refresh = () => {
      // A burst of changes causes one refresh.
      clearTimeout(timer);
      timer = setTimeout(() => LIVE_KEYS.forEach((queryKey) => client.invalidateQueries({ queryKey })), 250);
    };

    socket.on("connect", () => {
      setConnected(true);
      refresh();
    });
    socket.on("disconnect", (reason) => {
      setConnected(false);
      if (reason === "io server disconnect") client.invalidateQueries({ queryKey: ["me"] });
    });
    socket.on("complaint:changed", refresh);
    socket.on("notification", (notification) => {
      client.invalidateQueries({ queryKey: ["notifications"] });
      handler.current?.(notification);
    });
    return () => {
      clearTimeout(timer);
      socket.close();
    };
  }, [client]);

  return connected;
}

// The same for a customer watching one complaint.
export function useTrackUpdates(token, onUpdate) {
  const handler = useRef(onUpdate);
  useEffect(() => {
    handler.current = onUpdate;
  });
  useEffect(() => {
    if (!token) return undefined;
    const socket = io("/track", { auth: { token }, transports: ["websocket", "polling"] });
    socket.on("connect", () => handler.current());
    socket.on("updated", () => handler.current());
    return () => socket.close();
  }, [token]);
}
