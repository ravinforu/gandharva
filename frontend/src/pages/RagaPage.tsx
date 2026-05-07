import { useMemo, useState } from "react";

type RagaEntry = {
  name: string;
  system: "Carnatic" | "Hindustani";
  arohanam: string;
  avarohanam: string;
  mood: string;
  vadi?: string;
  samvadi?: string;
  notes?: string;
};

const RAGAS: RagaEntry[] = [
  // ── Carnatic ───────────────────────────────────────────────────────────────
  {
    name: "Shankarabharanam", system: "Carnatic",
    arohanam: "S R2 G3 M1 P D2 N3 Ṡ", avarohanam: "Ṡ N3 D2 P M1 G3 R2 S",
    mood: "Serene, majesty, devotion",
    notes: "Corresponds to the Western major scale. Parent raga of the 29th melakarta.",
  },
  {
    name: "Kalyani", system: "Carnatic",
    arohanam: "S R2 G3 M2 P D2 N3 Ṡ", avarohanam: "Ṡ N3 D2 P M2 G3 R2 S",
    mood: "Bright, expansive, auspicious",
    notes: "65th melakarta. Tritone (M2/F#) gives it an elevated, ethereal quality.",
  },
  {
    name: "Charukesi", system: "Carnatic",
    arohanam: "S R2 G3 M1 P D1 N2 Ṡ", avarohanam: "Ṡ N2 D1 P M1 G3 R2 S",
    mood: "Pathos, devotion, introspection",
    notes: "26th melakarta. Combination of major third and minor sixth creates bittersweet tension.",
  },
  {
    name: "Bhairavi", system: "Carnatic",
    arohanam: "S R1 G2 M1 P D1 N2 Ṡ", avarohanam: "Ṡ N2 D1 P M1 G2 R1 S",
    mood: "Sorrow, devotion, yearning",
    notes: "20th melakarta. Resembles natural minor. Widely used in film and classical compositions.",
  },
  {
    name: "Todi", system: "Carnatic",
    arohanam: "S R1 G2 M2 P D1 N3 Ṡ", avarohanam: "Ṡ N3 D1 P M2 G2 R1 S",
    mood: "Gravitas, concentration, deep devotion",
    notes: "8th melakarta. Tension between M2 and D1 creates a uniquely austere atmosphere.",
  },
  {
    name: "Mohanam", system: "Carnatic",
    arohanam: "S R2 G3 P D2 Ṡ", avarohanam: "Ṡ D2 P G3 R2 S",
    mood: "Joy, romance, lightness",
    notes: "Pentatonic major. Corresponds roughly to the major pentatonic scale.",
  },
  {
    name: "Hindolam", system: "Carnatic",
    arohanam: "S G2 M1 D1 N2 Ṡ", avarohanam: "Ṡ N2 D1 M1 G2 S",
    mood: "Meditative, calm, introspective",
    notes: "Pentatonic minor (Malkauns in Hindustani). Five swaras only; no Rishabha or Panchama.",
  },
  {
    name: "Hamsadhwani", system: "Carnatic",
    arohanam: "S R2 G3 P N3 Ṡ", avarohanam: "Ṡ N3 P G3 R2 S",
    mood: "Auspicious, celebratory, devotional",
    notes: "Five-note raga. Highly popular for mangalam and opening pieces.",
  },
  {
    name: "Natabhairavi", system: "Carnatic",
    arohanam: "S R2 G2 M1 P D1 N2 Ṡ", avarohanam: "Ṡ N2 D1 P M1 G2 R2 S",
    mood: "Melancholy, reflective",
    notes: "20th melakarta. Natural minor scale equivalent.",
  },
  {
    name: "Kharaharapriya", system: "Carnatic",
    arohanam: "S R2 G2 M1 P D2 N2 Ṡ", avarohanam: "Ṡ N2 D2 P M1 G2 R2 S",
    mood: "Devotion, sadness, longing",
    notes: "22nd melakarta. Dorian mode equivalent.",
  },
  {
    name: "Harikambhoji", system: "Carnatic",
    arohanam: "S R2 G3 M1 P D2 N2 Ṡ", avarohanam: "Ṡ N2 D2 P M1 G3 R2 S",
    mood: "Romantic, tender, bright",
    notes: "28th melakarta. Mixolydian mode equivalent.",
  },
  {
    name: "Mayamalavagowla", system: "Carnatic",
    arohanam: "S R1 G3 M1 P D1 N3 Ṡ", avarohanam: "Ṡ N3 D1 P M1 G3 R1 S",
    mood: "Earnest, traditional, grounded",
    notes: "15th melakarta. Double harmonic scale. Traditionally used for beginner instruction.",
  },
  {
    name: "Purvi", system: "Carnatic",
    arohanam: "S R1 G3 M2 P D1 N3 Ṡ", avarohanam: "Ṡ N3 D1 P M2 G3 R1 S",
    mood: "Grave, pre-sunset, meditative",
    notes: "Austere evening raga with tritone (M2) and flat second (R1).",
  },
  {
    name: "Durga", system: "Carnatic",
    arohanam: "S R2 M1 P D2 Ṡ", avarohanam: "Ṡ D2 P M1 R2 S",
    mood: "Energetic, devotional, powerful",
    notes: "Suspended pentatonic — no Ga or Ni. Sharp, rhythmic character.",
  },
  // ── Hindustani ────────────────────────────────────────────────────────────
  {
    name: "Yaman", system: "Hindustani",
    arohanam: "S R G M̈ P D N Ṡ", avarohanam: "Ṡ N D P M̈ G R S",
    mood: "Bright, romantic, expansive",
    vadi: "Ga", samvadi: "Ni",
    notes: "Equivalent to Kalyani. The teevra Ma (M2/F#) defines it. Performed at dusk.",
  },
  {
    name: "Bhairav", system: "Hindustani",
    arohanam: "S R̈ G M P D̈ N Ṡ", avarohanam: "Ṡ N D̈ P M G R̈ S",
    mood: "Serene, majestic, morning devotion",
    vadi: "Dha", samvadi: "Re",
    notes: "Morning raga. Komal Re and komal Dha create characteristic austere beauty.",
  },
  {
    name: "Darbari Kanada", system: "Hindustani",
    arohanam: "S R G̈ M P D̈ N̈ Ṡ", avarohanam: "Ṡ N̈ D̈ P M G̈ R S",
    mood: "Pathos, grandeur, late night",
    vadi: "Re", samvadi: "Pa",
    notes: "Attributed to Mian Tansen. Heavy use of andolan (oscillation) on Ga and Ni.",
  },
  {
    name: "Kafi", system: "Hindustani",
    arohanam: "S R G̈ M P D N̈ Ṡ", avarohanam: "Ṡ N̈ D P M G̈ R S",
    mood: "Romantic, playful (Holi, spring)",
    vadi: "Pa", samvadi: "Sa",
    notes: "Dorian equivalent. Basis for thumri and tappa genres.",
  },
  {
    name: "Marwa", system: "Hindustani",
    arohanam: "S R̈ G M̈ D N Ṡ", avarohanam: "Ṡ N D M̈ G R̈ S",
    mood: "Pensive, tense, pre-sunset",
    vadi: "Re", samvadi: "Dha",
    notes: "No Pa (Panchama varja). The tritone M2 with komal Re creates strong dissonance.",
  },
  {
    name: "Kedar", system: "Hindustani",
    arohanam: "S M P M̈ P D N Ṡ", avarohanam: "Ṡ N D P M̈ P M G R S",
    mood: "Contemplative, devotional, late evening",
    vadi: "Ma", samvadi: "Sa",
    notes: "Both Ma and teevra Ma are used. Ascending skips Sa directly to Ma.",
  },
  {
    name: "Desh", system: "Hindustani",
    arohanam: "S R G M P N Ṡ", avarohanam: "Ṡ N D P M G R S",
    mood: "Romantic, light, late evening",
    vadi: "Re", samvadi: "Pa",
    notes: "Komal Ni in descent. Basis of many popular songs and film music.",
  },
  {
    name: "Bhimpalasi", system: "Hindustani",
    arohanam: "S G̈ M P N̈ Ṡ", avarohanam: "Ṡ N̈ D P M G̈ R S",
    mood: "Tender, longing, afternoon",
    vadi: "Ma", samvadi: "Sa",
    notes: "Pentatonic ascent, full descent. Bhimpalasi evokes gentle yearning.",
  },
];

type System = "all" | "Carnatic" | "Hindustani";

export function RagaPage() {
  const [query, setQuery] = useState("");
  const [system, setSystem] = useState<System>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return RAGAS.filter((r) => {
      if (system !== "all" && r.system !== system) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.mood.toLowerCase().includes(q) ||
        r.arohanam.toLowerCase().includes(q) ||
        (r.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [query, system]);

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Raga Explorer</h2>
        <p className="text-sm text-studio-muted">
          {RAGAS.length} ragas — {RAGAS.filter((r) => r.system === "Carnatic").length} Carnatic,{" "}
          {RAGAS.filter((r) => r.system === "Hindustani").length} Hindustani.
          Click any card to see svara patterns and notes.
        </p>
      </div>

      <div className="card flex flex-wrap gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="flex-1 min-w-48 rounded bg-slate-900 px-3 py-2 text-sm"
          placeholder="Search by name, mood, or svara…"
        />
        <div className="flex gap-1 rounded bg-slate-900 p-1">
          {(["all", "Carnatic", "Hindustani"] as System[]).map((s) => (
            <button
              key={s}
              onClick={() => setSystem(s)}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors capitalize ${
                system === s ? "bg-studio-accent text-black" : "text-studio-muted hover:text-white"
              }`}
            >
              {s === "all" ? "All" : s}
            </button>
          ))}
        </div>
        <span className="self-center text-xs text-studio-muted">{filtered.length} shown</span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((r) => {
          const open = expanded === r.name;
          return (
            <button
              key={r.name}
              className="card text-left space-y-1 hover:border-studio-accent transition-colors border border-slate-700 rounded-lg p-4 w-full"
              onClick={() => setExpanded(open ? null : r.name)}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-base">{r.name}</span>
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                    r.system === "Carnatic"
                      ? "bg-emerald-900/60 text-emerald-300"
                      : "bg-violet-900/60 text-violet-300"
                  }`}
                >
                  {r.system}
                </span>
              </div>
              <p className="text-xs text-studio-muted">{r.mood}</p>

              {open && (
                <div className="mt-2 space-y-1.5 text-sm border-t border-slate-700 pt-2">
                  <div>
                    <span className="text-xs font-semibold text-studio-muted uppercase tracking-wide">Arohanam</span>
                    <p className="font-mono text-studio-accent">{r.arohanam}</p>
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-studio-muted uppercase tracking-wide">Avarohanam</span>
                    <p className="font-mono text-studio-accent">{r.avarohanam}</p>
                  </div>
                  {(r.vadi || r.samvadi) && (
                    <div className="flex gap-4 text-xs">
                      {r.vadi    && <span>Vadi: <strong>{r.vadi}</strong></span>}
                      {r.samvadi && <span>Samvadi: <strong>{r.samvadi}</strong></span>}
                    </div>
                  )}
                  {r.notes && (
                    <p className="text-xs text-studio-muted leading-relaxed">{r.notes}</p>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="card text-studio-muted text-sm">No ragas match your search.</div>
      )}
    </section>
  );
}
