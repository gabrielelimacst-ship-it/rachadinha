export type Kind = "filme" | "serie" | "livro";
export type Status = "quero" | "espera" | "consumindo" | "pausado" | "concluido" | "abandonado" | "repetido";
export type Outcome = "em_andamento" | "concluida" | "abandonada";
export type CountMode = "unicas" | "todas" | "so_primeira_vez";

export interface Season { number: number; name: string | null; episode_count: number | null; air_date: string | null; cover_url: string | null }

export interface Work {
  id: string; kind: Kind; source: "tmdb" | "google_books" | "open_library" | "manual";
  title: string; original_title: string | null; year: number | null; release_date: string | null; synopsis: string | null;
  cover_url: string | null; backdrop_url: string | null; genres: string[]; countries: string[]; language: string | null;
  directors: string[]; creators: string[]; authors: string[]; cast_members: string[];
  runtime_min: number | null; seasons_count: number | null; episodes_count: number | null; airing_status: string | null;
  publisher: string | null; pages: number | null; isbn13: string | null; synced_at: string | null;
  seasons: Season[]; work_external_ids: { provider: string; external_id: string }[];
}

export interface RatingScore { criterion_id: string; name: string; weight: number; score: number }
export interface Rating {
  id: string; experience_id: string; weighted_score: number | null; manual_score: number | null; created_at: string; rating_scores: RatingScore[];
}

export interface Experience {
  id: string; work_id: string; season_number: number | null; outcome: Outcome; started_on: string | null; finished_on: string | null;
  at_time: string | null; company: string | null; place: string | null; platform: string | null; mood: string | null;
  impressions: string | null; comments: string | null; quotes: string[]; photos: string[]; created_at: string;
  /** da mais antiga para a mais nova; a última é a que vale */
  ratings: Rating[];
}

export interface UserWork {
  work_id: string; status: Status; is_favorite: boolean; custom_title: string | null; custom_cover_url: string | null;
  custom_genres: string[] | null; note: string | null; added_at: string;
}

/** Uma obra na biblioteca da pessoa: catálogo + personalização + histórico, já reunidos. */
export interface Entry extends UserWork {
  work: Work;
  /** o que mostrar: a personalização vence o catálogo */
  title: string; cover: string | null; genres: string[];
  tags: Tag[];
  /** da mais antiga para a mais nova */
  experiences: Experience[];
  score: number | null;
}

export interface Tag { id: string; name: string }
export interface Criterion { id: string; kind: Kind; name: string; weight: number; position: number; archived: boolean }
export interface CurationItem { work_id: string; position: number; note: string | null; added_at: string }
export interface Curation {
  id: string; type: "lista" | "colecao"; name: string; description: string | null; cover_url: string | null; tags: string[];
  sort_mode: "manual" | "nota" | "data" | "titulo"; created_at: string; curation_items: CurationItem[];
}
export interface Goal { year: number; kind: Kind; target: number; count_mode: CountMode }
export interface Profile { id: string; display_name: string; settings: { inicio?: string[] } }
export interface Activity { id: number; verb: string; work_id: string | null; payload: Record<string, unknown>; created_at: string }
