/** Downloads can stall forever on a weak phone network, so each try has a deadline and a stalled one starts again. */
export async function get(url: string, tries = [10000, 15000, 45000]): Promise<Blob> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(tries[i]) });
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.blob();
    } catch (e) { if (i + 1 >= tries.length) throw e; await new Promise((ok) => setTimeout(ok, 400 * (i + 1))); }
  }
}

/** The same idea for code that is loaded on demand. */
export async function again<T>(load: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 1; ; i++) { try { return await load(); } catch (e) { if (i >= tries) throw e; await new Promise((ok) => setTimeout(ok, 500 * i)); } }
}
