export type DriveSuggestionDto = {
  id: number;
  itemId: number;
  itemName: string;
  itemGoogleId: string;
  itemKind: string;
  webViewLink: string | null;
  targetFolderGoogleId: string | null;
  targetFolderName: string | null;
  reason: string | null;
  confidence: number | null;
};

export type SuggestRunSummary = {
  created: number;
  analysed: number;
  message?: string;
};