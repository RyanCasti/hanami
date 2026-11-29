// The Food tab: the food ideas on their own, with a quick way to suggest somewhere to eat.
import { renderList, FOOD } from './ideas.js';

export const render = (els, ctx) => renderList(els, ctx, FOOD);
