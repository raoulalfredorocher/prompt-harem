export interface Env {
  GH_DISPATCH_TOKEN?: string;
  FIREBASE_PROJECT_ID: string;
}
/** Origine dei dati: l'export privato del catalogo identificato da un id segreto. */
export interface Source {
  env: Env;
  eid: string;
}
