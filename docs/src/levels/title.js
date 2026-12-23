/**
 * The title screen is a level too. The letters are ground, so while the menu
 * is up you can already run about on the name of the game.
 */
const LETTERS = ['#3d9bff', '#ffc21a', '#ff6f91', '#35c98f', '#9a78ff'];
const FIRST = 14, STEP = 5;      // where the C starts, and letter pitch

export const TITLE = {
  id: 'title', title: 'Cubby', world: 0, bpm: 104, index: 0,
  sink: 26,                      // tall screens see a long way down
  paint: (x, y) => {
    if (y < 8 || y > 12) return null;
    const i = Math.floor((x - FIRST) / STEP);
    return i >= 0 && i < 5 && (x - FIRST) % STEP < 4 ? LETTERS[i] : null;
  },
  rooms: [`
                         *
                                 *

              #### #  # ###  ###  # #
              #    #  # #  # #  # # #
              #    #  # ###  ###  ###
              #    #  # #  # #  #  #
         @    #### #### ###  ###   #               G
####################################################
####################################################
####################################################
####################################################
####################################################
####################################################
####################################################
####################################################`],
};
