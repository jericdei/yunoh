/** Tracks pending timeouts so a room can cancel all of them at once on phase changes. */
export class Scheduler {
  private readonly handles = new Set<ReturnType<typeof setTimeout>>();

  after(ms: number, task: () => void): void {
    const handle = setTimeout(() => {
      this.handles.delete(handle);
      task();
    }, ms);
    this.handles.add(handle);
  }

  clear(): void {
    for (const handle of this.handles) clearTimeout(handle);
    this.handles.clear();
  }
}
