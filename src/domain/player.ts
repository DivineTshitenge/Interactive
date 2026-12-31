import type { Id, IsoDate } from "./common";

export interface PlayerProfile {
  id: Id;
  displayName: string;
  isGuest: boolean;
  createdAt?: IsoDate;
}

export interface PlayerStats {
  storiesStarted: number;
  chaptersCompleted: number;
  choicesMade: number;
}

export interface SavedStory {
  storyId: Id;
  savedAt: IsoDate;
}
