/**
 * Bars: short rooms the daily song is put together from.
 *
 * Every one starts and ends on a few tiles of flat, safe ground at the same
 * height, and holds one note. So if each can be finished on its own, at every
 * tempo, then any order of them can be: walk to the join, wait for the beat you
 * need, go on. `tools/bars.mjs` checks exactly that.
 *
 * `hard` runs from 1 to 3.
 */
const F = (w) => `\n${'#'.repeat(w)}`;          // the bottom row
const pit = (l, gap, r) => `\n${'#'.repeat(l)}${' '.repeat(gap)}${'#'.repeat(r)}`.repeat(2) + `\n${'#'.repeat(l)}${'^'.repeat(gap)}${'#'.repeat(r)}` + F(l + gap + r);
const flat = (w) => F(w).repeat(3);

export const BARS = [
  { name: 'posts', hard: 1, art: `
             *

        ##        ##
####    ##   ##   ##   ####` + pit(4, 19, 4) },
  { name: 'climb', hard: 1, art: `
          *
        ######
   ##   ######
   ##   ######
   ##   ######
        ######
        ######
##################` + flat(18) },
  { name: 'crawl', hard: 1, art: `
     %%%%%%%%%%
     %%%%%%%%%%   +
     %%%%%%%%%%  ==
     %%%    %%%
     """ *  """
####################` + flat(20) },
  { name: 'shed', hard: 1, art: `

           *

#####             #####` + pit(5, 13, 5) },
  { name: 'cellar', hard: 1, art: `
######XX######
######  ######
######* ######
##############` },
  { name: 'spring', hard: 1, art: `
             *
           #####
           #####
           #####
     S     #####
####################` + flat(20) },
  { name: 'trade', hard: 2, art: `
             *
           2222
     111        111
####                  ####` + pit(4, 18, 4) },
  { name: 'lift', hard: 1, legend: { m: { dx: 9, beats: 8, thin: true } }, art: `
             +
           *

####mmm             ####` + pit(4, 16, 4) },
  { name: 'pests', hard: 1, art: `
             *
            ===
     H    H     H
#######################` + flat(23) },
  { name: 'updraft', hard: 1, art: `
      UUU  *
      UUU ####
      UUU ####
      UUU ####
      UUU ####
      UUU ####
###################` + flat(19) },
  { name: 'paper', hard: 2, art: `

            *
####OOOOO   ==  OOOOO####` + pit(4, 17, 4) },
  { name: 'shells', hard: 3, art: `
                  *
          o
              o        o
####                       ####` + pit(4, 23, 4) },
  { name: 'upside', hard: 2, art: `
########################
########################
####   vvv     vvv   ###
                    F
             *
   F
#####              #####` + pit(5, 14, 5) },
  { name: 'scales', hard: 2, art: `
            #######
            #######
            D     D
     P      D  *  D
######################` + flat(22) },
  { name: 'pulse', hard: 2, art: `
             *

    !!!  !!!!  !!!
######################` + flat(22) },
  { name: 'machines', hard: 2, legend: { k: { dy: 5, beats: 6, hazard: true }, l: { dy: -5, beats: 6, hazard: true } }, art: `

          *     ll
         ==     ll

      kk
      kk     ##
#######################` + flat(23) },
  { name: 'spit', hard: 2, art: `
           *
               T
          ##  ###
     ##   ##  ###
########################` + flat(24) },
  { name: 'plodder', hard: 1, legend: { p: { dx: 10, beats: 12, creature: 'plodder' } }, art: `
            +

           *

####                 ####
#### ppp             ####
#### ppp             ####
####^^^^^^^^^^^^^^^^^####
#########################` },
  { name: 'keys', hard: 1, art: `
                 *
           , , ,KKK
       , ,KKKKK
      KKK             ####
####                  ####`.replace('                  ####\n####', '\n####') + pit(4, 18, 4) },
  { name: 'drums', hard: 2, art: `
            ,       ,
        ,       ,       *
####    M       M         ####
####   ###     ###        ####` + pit(4, 22, 4) },
  { name: 'horn', hard: 2, legend: { j: { horn: 'right' } }, art: `
           ,  ,  ,
      j              *
####                ######` + pit(4, 16, 6) },
  { name: 'string', hard: 2, legend: { s: { string: true } }, art: `
     s
          ,
  ==          ,
                  ,
 ===
                     s *
####                  ######` + pit(4, 18, 6) },
  { name: 'crosswind', hard: 2, art: `
      RRRRRRRRRRR
      RRRRRR*RRRR
      RRRRRRRRRRR
#####               ####` + pit(5, 15, 4) },
  { name: 'whale', hard: 2, legend: { w: { dx: 11, dy: 1, beats: 12, creature: 'whale' } }, art: `
              *


####                      ####
####wwwww                 ####
####wwwww                 ####
####^^^^^^^^^^^^^^^^^^^^^^####
##############################` },
  { name: 'thread', hard: 3, art: `
        ####      ####
        vvvv      vvvv
             o  *
     111                 222
####                          ####` + pit(4, 26, 4) },
  { name: 'heavy', hard: 2, art: `
         %%%%
         %%%%   *
         %%%%  ===
         %%%%
#######################` + flat(23) },
];
