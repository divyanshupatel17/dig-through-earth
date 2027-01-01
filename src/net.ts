/** Downloads can stall forever on a weak phone network, so each try has a deadline and a stalled one starts again. */
export async function get(url: string, tries = [8000, 15000, 45000]): Promise<Blob> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(tries[i]) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.blob();
    } catch (e) { if (i + 1 >= tries.length) throw e; await new Promise((ok) => setTimeout(ok, 400 * (i + 1))); }
  }
}
