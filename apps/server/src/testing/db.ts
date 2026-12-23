import { connection } from "mongoose";

import { GlobalPreferencesModel, PrivateDataModel } from "../database/Models";

// Back to a server without users. The key that signs sessions stays, like the
// indexes, which dropping the database would remove.
export async function emptyDatabase() {
  await Promise.all(
    Object.entries(connection.collections)
      .filter(([name]) => name !== PrivateDataModel.collection.name)
      .map(([, collection]) => collection.deleteMany({})),
  );
  // Background requests go out at once
  await GlobalPreferencesModel.create({ spotifyDailyBudget: 100_000_000 });
}
