// The database returns at most 1,000 rows a request; this reads a list in pages until it is complete.
// `page` builds the same query for a given range, e.g. (a, b) => supabase.from("products").select("*").order("id").range(a, b).
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, size = 1000) {
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < size) return out;
  }
}
