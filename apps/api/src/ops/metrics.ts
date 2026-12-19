/**
 * Métriques au format d'exposition Prometheus (CDC §6.5 et §9).
 *
 * Volontairement minimales et sans dépendance : des compteurs, des histogrammes,
 * et des jauges calculées au moment du scrape (état de la base, budget d'appels).
 * Les compteurs sont **par instance** : le scrapeur les additionne, c'est son
 * métier. Seules les jauges lues dans la base ou Redis sont globales.
 */
export type Labels = Record<string, string>;

export type Sample = {
  name: string;
  help: string;
  labels?: Labels;
  value: number;
};

type Counter = { name: string; labels: Labels; value: number };
type Histogram = { name: string; labels: Labels; counts: number[]; sum: number; total: number };

const BUCKETS_S = [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

const key = (name: string, labels: Labels) =>
  name + JSON.stringify(Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)));

const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/"/g, '\\"');

const format = (labels: Labels) => {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  return `{${entries.map(([k, v]) => `${k}="${escape(v)}"`).join(',')}}`;
};

export class Metrics {
  private readonly counters = new Map<string, Counter>();
  private readonly histograms = new Map<string, Histogram>();
  private readonly collectors: (() => Promise<Sample[]>)[] = [];

  inc(name: string, labels: Labels = {}, by = 1): void {
    const k = key(name, labels);
    const current = this.counters.get(k);
    if (current) current.value += by;
    else this.counters.set(k, { name, labels, value: by });
  }

  observe(name: string, labels: Labels, seconds: number): void {
    const k = key(name, labels);
    let h = this.histograms.get(k);
    if (!h) {
      h = { name, labels, counts: BUCKETS_S.map(() => 0), sum: 0, total: 0 };
      this.histograms.set(k, h);
    }
    BUCKETS_S.forEach((bound, i) => {
      if (seconds <= bound) h.counts[i]! += 1;
    });
    h.sum += seconds;
    h.total += 1;
  }

  /** Jauge calculée à chaque scrape. Une collecte qui échoue ne casse pas les autres. */
  addCollector(collector: () => Promise<Sample[]>): void {
    this.collectors.push(collector);
  }

  async render(): Promise<string> {
    const lines: string[] = [];
    const typed = new Set<string>();
    const head = (name: string, type: string, help = '') => {
      if (typed.has(name)) return;
      typed.add(name);
      if (help) lines.push(`# HELP ${name} ${help}`);
      lines.push(`# TYPE ${name} ${type}`);
    };

    for (const c of this.counters.values()) {
      head(c.name, 'counter');
      lines.push(`${c.name}${format(c.labels)} ${c.value}`);
    }

    for (const h of this.histograms.values()) {
      head(h.name, 'histogram');
      BUCKETS_S.forEach((bound, i) => {
        lines.push(`${h.name}_bucket${format({ ...h.labels, le: String(bound) })} ${h.counts[i]}`);
      });
      lines.push(`${h.name}_bucket${format({ ...h.labels, le: '+Inf' })} ${h.total}`);
      lines.push(`${h.name}_sum${format(h.labels)} ${h.sum}`);
      lines.push(`${h.name}_count${format(h.labels)} ${h.total}`);
    }

    for (const collect of this.collectors) {
      try {
        for (const s of await collect()) {
          head(s.name, 'gauge', s.help);
          lines.push(`${s.name}${format(s.labels ?? {})} ${s.value}`);
        }
      } catch (error) {
        lines.push(`# collecte en échec : ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    return lines.join('\n') + '\n';
  }
}
