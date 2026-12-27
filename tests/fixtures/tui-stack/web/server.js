import net from 'node:net';

const port = 39102;
const server = net.createServer(socket => {
  socket.on('error', () => {});
  socket.end('ok\n');
});
server.listen(port, () => {
  console.log(`web ready on ${port}`);
  for (let i = 1; i <= 20; i++) console.log(`web tick ${i}`);
  console.log(`web payload ${'y'.repeat(160)}`);
  // Each character is two columns. Clipping by string length leaves the row
  // wider than the logs pane, and the terminal wraps it onto the next line.
  console.log(`web wide ${'界'.repeat(80)}`);
  setTimeout(() => {
    let n = 0;
    setInterval(() => {
      n += 1;
      console.log(`web beat ${n}`);
    }, 400);
  }, 4000);
});
process.on('SIGTERM', () => { server.close(); process.exit(0); });
