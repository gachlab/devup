import net from 'node:net';

const port = 39102;
const server = net.createServer(socket => {
  socket.on('error', () => {});
  socket.end('ok\n');
});
server.listen(port, () => {
  console.log(`web ready on ${port}`);
  console.log(`web payload ${'y'.repeat(160)}`);
});
process.on('SIGTERM', () => { server.close(); process.exit(0); });
