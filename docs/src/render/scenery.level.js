import { getLevel, stand } from '../levels/index.js';
import { partyOf } from '../levels/party.js';

/** The level a request for scenery is about. */
export const levelFor = ({ index, data, party = 1 }) => partyOf(index >= 0 ? getLevel(index) : stand(data), party);
