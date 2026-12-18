/** The Studio's MongoDB storage (DS_STORAGE=mongo): the design-system store, the fonts and the Studio repository. */
import { mongoConfig, sharedDb, type DbProvider, type MongoConfig } from './client';
import { MongoDesignSystemStore } from './design-system-store';
import { MongoFontStore } from './font-store';
import { MongoStudioRepository } from './studio-repository';

export { mongoConfig, sharedDb, type DbProvider, type MongoConfig } from './client';
export { MongoDesignSystemStore } from './design-system-store';
export { MongoFontStore } from './font-store';
export { MongoStudioRepository } from './studio-repository';

export function mongoStorage(db: DbProvider = sharedDb(mongoConfig())) {
  const store = new MongoDesignSystemStore(db, '/ds');
  return { store, fonts: new MongoFontStore(db), repository: new MongoStudioRepository(db), pointerStamp: (systemId: string) => store.currentStamp(systemId) };
}
