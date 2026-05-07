import { useMemo, useState } from "react";

type TalaEntry = {
  name: string;
  system: "Carnatic" | "Hindustani";
  beats: number;
  structure: string;
  tempoRange: string;
  mood: string;
  notes?: string;
};

const TALAS: TalaEntry[] = [
  // ── Carnatic ───────────────────────────────────────────────────────────────
  {
    name: "Adi Tala", system: "Carnatic",
    beats: 8, structure: "4 + 2 + 2 (Laghu + Drutam + Drutam)",
    tempoRange: "50–160 BPM",
    mood: "Versatile — most common Carnatic tala",
    notes: "Used in the vast majority of Carnatic compositions. Subdivisions in 4 allow complex rhythmic phrases.",
  },
  {
    name: "Rupaka Tala", system: "Carnatic",
    beats: 6, structure: "2 + 4 (Drutam + Laghu)",
    tempoRange: "50–140 BPM",
    mood: "Light, flowing",
    notes: "Frequently used in kritis and fast-paced compositions.",
  },
  {
    name: "Khanda Chapu", system: "Carnatic",
    beats: 5, structure: "2 + 3",
    tempoRange: "70–180 BPM",
    mood: "Lively, folk-influenced",
    notes: "Uneven grouping. Common in folk-derived Carnatic compositions and film music.",
  },
  {
    name: "Misra Chapu", system: "Carnatic",
    beats: 7, structure: "3 + 4",
    tempoRange: "50–140 BPM",
    mood: "Meditative, devotional",
    notes: "Popular in padams and javalis. The 3+4 split gives a gentle syncopated feel.",
  },
  {
    name: "Sankeerna Chapu", system: "Carnatic",
    beats: 9, structure: "2 + 3 + 4",
    tempoRange: "50–120 BPM",
    mood: "Challenging, intricate",
    notes: "Less common; used in advanced compositions for rhythmic variety.",
  },
  {
    name: "Dhruva Tala", system: "Carnatic",
    beats: 14, structure: "4 + 2 + 4 + 4 (Laghu × 3 + Drutam)",
    tempoRange: "30–80 BPM",
    mood: "Stately, elaborate",
    notes: "One of the seven Suladi Talas. Long cycle used in elaborate compositions.",
  },
  {
    name: "Matya Tala", system: "Carnatic",
    beats: 9, structure: "4 + 2 + 3",
    tempoRange: "40–100 BPM",
    mood: "Measured, contemplative",
    notes: "Among the Suladi Talas. Moderate use in medium-tempo compositions.",
  },
  {
    name: "Ata Tala", system: "Carnatic",
    beats: 14, structure: "5 + 5 + 2 + 2",
    tempoRange: "30–80 BPM",
    mood: "Grand, ceremonial",
    notes: "Extended cycle. Used in large-scale compositions and dance forms.",
  },
  // ── Hindustani ────────────────────────────────────────────────────────────
  {
    name: "Teentaal", system: "Hindustani",
    beats: 16, structure: "4 + 4 + 4 + 4 (4 vibhags)",
    tempoRange: "30–130 BPM",
    mood: "Balanced, powerful — the primary Hindustani tala",
    notes: "Most commonly used tala in Hindustani classical. Sam on beat 1, khali on beat 9.",
  },
  {
    name: "Ektaal", system: "Hindustani",
    beats: 12, structure: "2 + 2 + 2 + 2 + 2 + 2 (6 vibhags)",
    tempoRange: "30–100 BPM",
    mood: "Subtle, meditative — used in khayal vilambit",
    notes: "Deceptively complex; often used at slow tempo where beats are hard to count.",
  },
  {
    name: "Jhaptaal", system: "Hindustani",
    beats: 10, structure: "2 + 3 + 2 + 3",
    tempoRange: "40–120 BPM",
    mood: "Brisk, decisive",
    notes: "Asymmetric grouping gives a characteristic lilt. Used in medium-tempo khayals.",
  },
  {
    name: "Rupaktal", system: "Hindustani",
    beats: 7, structure: "3 + 2 + 2",
    tempoRange: "50–140 BPM",
    mood: "Light, dance-like",
    notes: "Unique in that sam falls on a khali (empty) beat. Creates a unique float.",
  },
  {
    name: "Dadra", system: "Hindustani",
    beats: 6, structure: "3 + 3",
    tempoRange: "80–200 BPM",
    mood: "Playful, romantic — semi-classical",
    notes: "Light tala used in dadra, thumri, and folk-influenced compositions.",
  },
  {
    name: "Keherwa", system: "Hindustani",
    beats: 8, structure: "4 + 4",
    tempoRange: "70–200 BPM",
    mood: "Lively, folk, popular",
    notes: "Backbone of many popular and film songs. Simple and energetic.",
  },
  {
    name: "Deepchandi", system: "Hindustani",
    beats: 14, structure: "3 + 4 + 3 + 4",
    tempoRange: "25–70 BPM",
    mood: "Languid, expansive — slow semi-classical",
    notes: "Used in slow thumris and dadras. The generous uneven grouping allows extensive ornamentation.",
  },
  {
    name: "Tilwada", system: "Hindustani",
    beats: 16, structure: "4 + 4 + 4 + 4 (like Teentaal but slower)",
    tempoRange: "25–70 BPM",
    mood: "Meditative, expansive",
    notes: "Similar to Teentaal but played in vilambit laya with distinct theka.",
  },
  {
    name: "Jhoomra", system: "Hindustani",
    beats: 14, structure: "3 + 4 + 3 + 4",
    tempoRange: "25–70 BPM",
    mood: "Languid, introspective",
    notes: "Used in slow khayals. Resembles Deepchandi but with a different theka.",
  },
  {
    name: "Dhamar", system: "Hindustani",
    beats: 14, structure: "5 + 2 + 3 + 4",
    tempoRange: "25–80 BPM",
    mood: "Festive, devotional (Holi season)",
    notes: "Associated with dhamar genre compositions. Intricate asymmetric grouping.",
  },
  {
    name: "Chautal", system: "Hindustani",
    beats: 12, structure: "2 + 2 + 2 + 2 + 2 + 2 (6 equal vibhags)",
    tempoRange: "30–90 BPM",
    mood: "Vigorous, classical",
    notes: "Used in dhrupad. The six equal divisions provide a stately framework.",
  },
  {
    name: "Brahmataal", system: "Hindustani",
    beats: 28, structure: "7 × 4",
    tempoRange: "15–50 BPM",
    mood: "Rare, ceremonial, extraordinarily slow",
    notes: "One of the longest cycles. Used in rare dhrupad compositions.",
  },
];

type System = "all" | "Carnatic" | "Hindustani";

export function TalaPage() {
  const [query, setQuery] = useState("");
  const [system, setSystem] = useState<System>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return TALAS.filter((t) => {
      if (system !== "all" && t.system !== system) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.mood.toLowerCase().includes(q) ||
        t.structure.toLowerCase().includes(q) ||
        (t.notes ?? "").toLowerCase().includes(q)
      );
    });
  }, [query, system]);

  return (
    <section className="space-y-4">
      <div className="card">
        <h2 className="text-xl font-semibold">Tala Explorer</h2>
        <p className="text-sm text-studio-muted">
          {TALAS.length} talas — {TALAS.filter((t) => t.system === "Carnatic").length} Carnatic,{" "}
          {TALAS.filter((t) => t.system === "Hindustani").length} Hindustani.
          Click any card to see structure and performance notes.
        </p>
      </div>

      <div className="card flex flex-wrap gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="flex-1 min-w-48 rounded bg-slate-900 px-3 py-2 text-sm"
          placeholder="Search by name, beats, or mood…"
        />
        <div className="flex gap-1 rounded bg-slate-900 p-1">
          {(["all", "Carnatic", "Hindustani"] as System[]).map((s) => (
            <button
              key={s}
              onClick={() => setSystem(s)}
              className={`rounded px-3 py-1.5 text-sm font-medium transition-colors ${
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
        {filtered.map((t) => {
          const open = expanded === t.name;
          return (
            <button
              key={t.name}
              className="card text-left space-y-1 hover:border-studio-accent transition-colors border border-slate-700 rounded-lg p-4 w-full"
              onClick={() => setExpanded(open ? null : t.name)}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-base">{t.name}</span>
                <div className="flex gap-1 shrink-0">
                  <span className={`rounded px-2 py-0.5 text-xs font-medium ${
                    t.system === "Carnatic"
                      ? "bg-emerald-900/60 text-emerald-300"
                      : "bg-violet-900/60 text-violet-300"
                  }`}>
                    {t.system}
                  </span>
                  <span className="rounded bg-slate-700 px-2 py-0.5 text-xs font-mono">
                    {t.beats} beats
                  </span>
                </div>
              </div>
              <p className="text-xs text-studio-muted">{t.mood}</p>

              {open && (
                <div className="mt-2 space-y-1.5 text-sm border-t border-slate-700 pt-2">
                  <div>
                    <span className="text-xs font-semibold text-studio-muted uppercase tracking-wide">Structure</span>
                    <p className="font-mono text-studio-accent">{t.structure}</p>
                  </div>
                  <div className="text-xs text-studio-muted">
                    Typical tempo: {t.tempoRange}
                  </div>
                  {t.notes && (
                    <p className="text-xs text-studio-muted leading-relaxed">{t.notes}</p>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <div className="card text-studio-muted text-sm">No talas match your search.</div>
      )}
    </section>
  );
}
