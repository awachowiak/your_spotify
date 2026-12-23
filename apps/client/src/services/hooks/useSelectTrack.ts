import { RefObject, useEffect, useState } from "react";

import { VirtualElement } from "../../components/RightClickable/RightClickable";
import { compact } from "../tools";

interface UseSelectTracksProps {
  tracks: Array<{ id: string }>;
  // What the list is loaded for (period, sort). The selection holds row
  // indexes, so it is cleared when the list loads again for something else.
  listKey: string | number;
  // Set while something is selected, for the same reason
  holdRef: RefObject<boolean>;
}

export function useSelectTracks({
  tracks,
  listKey,
  holdRef,
}: UseSelectTracksProps) {
  const [selectedTracks, setSelectedTracks] = useState<number[]>([]);
  const [anchor, setAnchor] = useState<VirtualElement | undefined>();
  const [selectedFor, setSelectedFor] = useState(listKey);

  if (selectedFor !== listKey) {
    setSelectedFor(listKey);
    setSelectedTracks([]);
    setAnchor(undefined);
  }

  const isHeld = selectedTracks.length > 0 || anchor !== undefined;
  useEffect(() => {
    holdRef.current = isHeld;
  }, [holdRef, isHeld]);

  const uniqSongIds = compact(selectedTracks.map((index) => tracks[index]?.id));

  return { anchor, setAnchor, selectedTracks, setSelectedTracks, uniqSongIds };
}
