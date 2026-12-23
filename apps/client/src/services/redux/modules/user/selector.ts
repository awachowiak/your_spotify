import { createSelector } from "@reduxjs/toolkit";

import { RootState } from "../..";
import { isSnowing } from "../../../atmosphere";
import {
  getPresetDates,
  getRawIntervalDetail,
  RawIntervalDetail,
} from "../../../intervals";
import { fromReduxIntervalDetail } from "./utils";

const selectUserState = (state: RootState) => state.user;
// Presets end now, which is not part of the state. The dates are an argument of
// the memoized selector, not one of its input selectors: with the same state it
// returns its last result without running those, so the end would stand still.
const withPresetDates = <T>(compute: (state: RootState["user"]) => T) => {
  const select = createSelector(
    [
      (user: RootState["user"]) => user,
      (_user: RootState["user"], dates: ReturnType<typeof getPresetDates>) =>
        dates,
    ],
    compute,
  );
  return (state: RootState) => select(selectUserState(state), getPresetDates());
};

export const selectLoaded = createSelector(
  selectUserState,
  (state) => state.loaded,
);
export const selectUser = createSelector(
  selectUserState,
  (state) => state.user,
);
export const selectIntervalDetail = withPresetDates((state) =>
  fromReduxIntervalDetail(state.intervalDetail),
);

export const selectRawIntervalDetail = withPresetDates(
  (state): RawIntervalDetail =>
    getRawIntervalDetail(
      fromReduxIntervalDetail(state.intervalDetail),
      state.user ?? undefined,
    ),
);

export const selectRawAllInterval = withPresetDates(
  (state): RawIntervalDetail =>
    getRawIntervalDetail(
      fromReduxIntervalDetail({ type: "userbased", index: 0 }),
      state.user ?? undefined,
    ),
);

export const selectPublicToken = createSelector(
  selectUserState,
  (state) => state.publicToken,
);
export const selectIsPublic = createSelector(selectPublicToken, (token) =>
  Boolean(token),
);
export const selectDarkMode = createSelector(
  selectUser,
  (user) => user?.settings.darkMode ?? "follow",
);
export const selectAtmosphere = createSelector(
  selectUser,
  (user) => user?.settings.atmosphere ?? "snow",
);
export const selectSnowing = createSelector(
  selectUser,
  selectAtmosphere,
  (user, atmosphere) => isSnowing(atmosphere, user?.christmasMusic),
);
export const selectTimezone = createSelector(
  selectUser,
  (user) => user?.settings.timezone ?? "follow",
);
export const selectDateFormat = createSelector(
  selectUser,
  (user) => user?.settings.dateFormat ?? "default",
);
export const selectWeekStartsOn = createSelector(
  selectUser,
  (user) => user?.settings.weekStartsOn ?? 1,
);
export const selectStatMeasurement = createSelector(
  selectUser,
  (user) => user?.settings.metricUsed ?? "number",
);
export const selectBlacklistedArtist = (artistId: string) =>
  createSelector(selectUser, (user) =>
    Boolean(user?.settings.blacklistedArtists?.find((art) => art === artistId)),
  );
export const selectBlacklistedArtists = createSelector(
  selectUser,
  (user) => user?.settings.blacklistedArtists ?? [],
);
