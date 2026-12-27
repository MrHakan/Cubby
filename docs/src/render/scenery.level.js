import { getLevel, stand } from '../levels/index.js';
import { partyOf } from '../levels/party.js';
import { getRope } from '../levels/ropes.js';
import { getKnot } from '../levels/knot.js';

/** The level a request for scenery is about. */
export const levelFor = ({ index, rope, knot, data, party = 1 }) => partyOf(knot ? getKnot(knot)[1] : rope >= 0 ? getRope(rope) : index >= 0 ? getLevel(index) : stand(data), party);
