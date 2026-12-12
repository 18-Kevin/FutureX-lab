// This verifies the socket from the app to the provider, including when the
// PostgreSQL backend sees a separate connection from a managed proxy.
export function hasVerifiedPostgresTLS(client) {
  const socket = client.connection?.stream;
  return socket?.encrypted === true && socket.authorized === true &&
    ['TLSv1.2', 'TLSv1.3'].includes(socket.getProtocol?.());
}
