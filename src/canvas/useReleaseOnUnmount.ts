import { createContext, useContext, useEffect } from "react";

/** `GraphCanvas` drops the hover and focus of the node with this id. */
export const ReleaseNodeContext = createContext<(id: string) => void>(() => {});

/**
 * Releases a card's hover and focus when it leaves the DOM (scrolled out of view, removed,
 * collapsed): the browser and React then send no mouse-leave or blur for it.
 */
export function useReleaseOnUnmount(id: string): void {
  const release = useContext(ReleaseNodeContext);
  useEffect(() => () => release(id), [release, id]);
}
