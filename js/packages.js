// Packages: groups of nearby ideas (food and things to do) that fit together, with a rough time for the lot.
// Stored as trip.packages; an idea joins one with `package: "<package id>"`.

const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);

export const packagesOf = (trip, city = 'all') =>
  list(trip.packages).filter((p) => typeof p.id === 'string' && p.id && (city === 'all' || p.city === city || !p.city));

export const packageOf = (trip, idea) => (idea?.package ? list(trip.packages).find((p) => p.id === idea.package) || null : null);

export const packageIdeas = (trip, pkg) => trip.ideas.filter((i) => i.package === pkg.id);

// Pairs are written once, on either package; both sides show them.
export const pairsFor = (trip, pkg) => {
  const all = list(trip.packages);
  const name = (id) => all.find((p) => p.id === id)?.name;
  const out = [];
  for (const pr of list(pkg.pairs)) if (name(pr.with)) out.push({ id: pr.with, name: name(pr.with), text: pr.text || '' });
  for (const other of all) {
    if (other.id === pkg.id) continue;
    for (const pr of list(other.pairs)) if (pr.with === pkg.id && !out.some((o) => o.id === other.id)) out.push({ id: other.id, name: other.name, text: pr.text || '' });
  }
  return out;
};
