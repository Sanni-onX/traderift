export function connectTicker({
  createSocket,
  onOpen,
  onMessage,
  onError = () => {},
  retryMs = 1000,
  schedule = setTimeout,
  cancel = clearTimeout,
}) {
  let stopped = false,
    socket,
    timer;
  function connect() {
    if (stopped) return;
    const ws = (socket = createSocket());
    let failed = false;
    function retry(error) {
      if (failed || stopped) return;
      failed = true;
      if (error) onError(error);
      // Guard first: close() can synchronously dispatch another error in Node.
      try {
        ws.close();
      } catch {
        /* Already failed or closed. */
      }
      timer = schedule(connect, retryMs);
    }
    ws.addEventListener('open', () => {
      if (!failed && !stopped) onOpen(ws);
    });
    ws.addEventListener('message', (event) => {
      if (!failed && !stopped) onMessage(event);
    });
    ws.addEventListener('error', retry);
    ws.addEventListener('close', () => retry());
  }
  connect();
  return () => {
    stopped = true;
    if (timer) cancel(timer);
    try {
      socket?.close();
    } catch {
      /* Cleanup only. */
    }
  };
}
