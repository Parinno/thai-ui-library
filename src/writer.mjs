// Which side may replace library.json and move the state pointer: the scheduled workflow or the machine that ran the
// capture before it (ADR 0011). published/writer.json holds it, where both sides' keys can read it. B2 has no
// conditional write, so each writer reads it again right before it writes. `published` is a storage scoped to published/.
export const WORKFLOW = 'workflow';
export const MACHINE = 'machine';
export const SWITCHING = 'switching'; // state is moving between the two; neither publishes
export const WRITER_KEY = 'writer.json';

// Who writes a prefix nobody has claimed yet: the machine published the live one first; a trial has only the workflow.
export const unclaimedWriter = (root) => (root === 'trial/' ? WORKFLOW : MACHINE);

export async function writerOf(published, unclaimed = MACHINE) {
  const object = await published.getObject(WRITER_KEY);
  return object ? JSON.parse(object.bytes.toString('utf8')).writer : unclaimed;
}

export async function setWriter(published, writer) {
  await published.put(WRITER_KEY, Buffer.from(`${JSON.stringify({ writer })}\n`), 'application/json');
}

export async function assertWriter(published, me, unclaimed = MACHINE) {
  const writer = await writerOf(published, unclaimed);
  if (writer !== me) throw new Error(`the library's writer is ${writer}, not ${me}; nothing more was written`);
}
