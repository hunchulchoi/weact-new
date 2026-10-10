import type { StoryCategory } from './cms';

/** The server chooses draft ownership and fixture scope; clients supply only these fields. */
export type EditorCreateInput={
  resource:`stories.${StoryCategory}`;
  title:string;
  category:StoryCategory;
  mutationId:string;
};
