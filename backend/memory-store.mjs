// In-memory storage with the same methods as the DynamoDB one: for the local dev server and the tests.
export function memoryStore() {
  const reports = [];
  const notes = new Map();
  return {
    put: async (r) => { reports.unshift(r); },
    since: async (t) => reports.filter((r) => r.at >= t),
    getReport: async (at, id) => reports.find((r) => r.at === at && r.id === id) ?? null,
    putNote: async (n) => { notes.set(`${n.reportId}#${n.q}#${n.kind}`, n); },
    notes: async () => [...notes.values()],
  };
}
