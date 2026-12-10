export interface ITheme {
  theme_id: number;
  creator: number;
  title: string;
  private: boolean;
  imgOrString: boolean;
  img?: string;
  questions: number[];
  tags: string[];
  // Dossier libre du créateur, comme pour les questions (cf. IFolder, kind "theme").
  // Absent = "sans dossier".
  folder_id?: number;
}
