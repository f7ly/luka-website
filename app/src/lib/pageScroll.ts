// How far a page is scrolled (negative while it is pulled down), shared with the pictures at the top
// of the page so they stretch up instead of leaving an empty gap.
import { createContext, useContext } from 'react';
import type { SharedValue } from 'react-native-reanimated';

export const PageScroll = createContext<SharedValue<number> | null>(null);
export const usePagePull = () => useContext(PageScroll);
