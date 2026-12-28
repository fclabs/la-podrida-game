// Worker entry of `pnpm eval-plays --workers W`: plays one game per message and posts its figures.
import { parentPort } from 'node:worker_threads';
import { runGameTask, type GameTask, type WorkerReply } from './eval-plays';

parentPort?.on('message', ({ id, task }: { id: number; task: GameTask }) => {
  let reply: WorkerReply;
  try {
    reply = { kind: 'result', id, result: runGameTask(task) };
  } catch (error) {
    reply = { kind: 'error', message: error instanceof Error ? error.message : String(error) };
  }
  parentPort?.postMessage(reply);
});
