// 그림 파일 목록. 빌드할 때 HTML 안에 넣는다.
import astro from '../../assets/people/astro.webp'
import cat from '../../assets/people/cat.webp'
import cyborg from '../../assets/people/cyborg.webp'
import desk from '../../assets/people/desk.webp'
import elf from '../../assets/people/elf.webp'
import hoodie from '../../assets/people/hoodie.webp'
import mechanic from '../../assets/people/mechanic.webp'
import neon from '../../assets/people/neon.webp'
import pilot from '../../assets/people/pilot.webp'
import varsity from '../../assets/people/varsity.webp'
import witch from '../../assets/people/witch.webp'
import cyber_0 from '../../assets/tiles/cyber-0.webp'
import cyber_1 from '../../assets/tiles/cyber-1.webp'
import cyber_2 from '../../assets/tiles/cyber-2.webp'
import cyber_3 from '../../assets/tiles/cyber-3.webp'
import cyber_4 from '../../assets/tiles/cyber-4.webp'
import cyber_5 from '../../assets/tiles/cyber-5.webp'
import cyber_6 from '../../assets/tiles/cyber-6.webp'
import cyber_7 from '../../assets/tiles/cyber-7.webp'
import cyber_8 from '../../assets/tiles/cyber-8.webp'
import cyber_9 from '../../assets/tiles/cyber-9.webp'
import cyber_10 from '../../assets/tiles/cyber-10.webp'
import cyber_11 from '../../assets/tiles/cyber-11.webp'
import cyber_12 from '../../assets/tiles/cyber-12.webp'
import cyber_13 from '../../assets/tiles/cyber-13.webp'
import cyber_14 from '../../assets/tiles/cyber-14.webp'
import cyber_15 from '../../assets/tiles/cyber-15.webp'
import fantasy_0 from '../../assets/tiles/fantasy-0.webp'
import fantasy_1 from '../../assets/tiles/fantasy-1.webp'
import fantasy_2 from '../../assets/tiles/fantasy-2.webp'
import fantasy_3 from '../../assets/tiles/fantasy-3.webp'
import fantasy_4 from '../../assets/tiles/fantasy-4.webp'
import fantasy_5 from '../../assets/tiles/fantasy-5.webp'
import fantasy_6 from '../../assets/tiles/fantasy-6.webp'
import fantasy_7 from '../../assets/tiles/fantasy-7.webp'
import fantasy_8 from '../../assets/tiles/fantasy-8.webp'
import fantasy_9 from '../../assets/tiles/fantasy-9.webp'
import fantasy_10 from '../../assets/tiles/fantasy-10.webp'
import fantasy_11 from '../../assets/tiles/fantasy-11.webp'
import fantasy_12 from '../../assets/tiles/fantasy-12.webp'
import fantasy_13 from '../../assets/tiles/fantasy-13.webp'
import fantasy_14 from '../../assets/tiles/fantasy-14.webp'
import fantasy_15 from '../../assets/tiles/fantasy-15.webp'
import modern_0 from '../../assets/tiles/modern-0.webp'
import modern_1 from '../../assets/tiles/modern-1.webp'
import modern_2 from '../../assets/tiles/modern-2.webp'
import modern_3 from '../../assets/tiles/modern-3.webp'
import modern_4 from '../../assets/tiles/modern-4.webp'
import modern_5 from '../../assets/tiles/modern-5.webp'
import modern_6 from '../../assets/tiles/modern-6.webp'
import modern_7 from '../../assets/tiles/modern-7.webp'
import modern_8 from '../../assets/tiles/modern-8.webp'
import modern_9 from '../../assets/tiles/modern-9.webp'
import modern_10 from '../../assets/tiles/modern-10.webp'
import modern_11 from '../../assets/tiles/modern-11.webp'
import modern_12 from '../../assets/tiles/modern-12.webp'
import modern_13 from '../../assets/tiles/modern-13.webp'
import modern_14 from '../../assets/tiles/modern-14.webp'
import modern_15 from '../../assets/tiles/modern-15.webp'
import sf_0 from '../../assets/tiles/sf-0.webp'
import sf_1 from '../../assets/tiles/sf-1.webp'
import sf_2 from '../../assets/tiles/sf-2.webp'
import sf_3 from '../../assets/tiles/sf-3.webp'
import sf_4 from '../../assets/tiles/sf-4.webp'
import sf_5 from '../../assets/tiles/sf-5.webp'
import sf_6 from '../../assets/tiles/sf-6.webp'
import sf_7 from '../../assets/tiles/sf-7.webp'
import sf_8 from '../../assets/tiles/sf-8.webp'
import sf_9 from '../../assets/tiles/sf-9.webp'
import sf_10 from '../../assets/tiles/sf-10.webp'
import sf_11 from '../../assets/tiles/sf-11.webp'
import sf_12 from '../../assets/tiles/sf-12.webp'
import sf_13 from '../../assets/tiles/sf-13.webp'
import sf_14 from '../../assets/tiles/sf-14.webp'
import sf_15 from '../../assets/tiles/sf-15.webp'
import steam_0 from '../../assets/tiles/steam-0.webp'
import steam_1 from '../../assets/tiles/steam-1.webp'
import steam_2 from '../../assets/tiles/steam-2.webp'
import steam_3 from '../../assets/tiles/steam-3.webp'
import steam_4 from '../../assets/tiles/steam-4.webp'
import steam_5 from '../../assets/tiles/steam-5.webp'
import steam_6 from '../../assets/tiles/steam-6.webp'
import steam_7 from '../../assets/tiles/steam-7.webp'
import steam_8 from '../../assets/tiles/steam-8.webp'
import steam_9 from '../../assets/tiles/steam-9.webp'
import steam_10 from '../../assets/tiles/steam-10.webp'
import steam_11 from '../../assets/tiles/steam-11.webp'
import steam_12 from '../../assets/tiles/steam-12.webp'
import steam_13 from '../../assets/tiles/steam-13.webp'
import steam_14 from '../../assets/tiles/steam-14.webp'
import steam_15 from '../../assets/tiles/steam-15.webp'

/** 옷차림별 캐릭터 시트 (100×150 프레임, 8열 × 6행: 대기·걷기·달리기·작업·인사·기쁨) */
export const PEOPLE = { astro, cat, cyborg, desk, elf, hoodie, mechanic, neon, pilot, varsity, witch }

/** 세계관별 바닥·가구 그림 */
export const TILES = {
  'cyber-0': cyber_0,
  'cyber-1': cyber_1,
  'cyber-2': cyber_2,
  'cyber-3': cyber_3,
  'cyber-4': cyber_4,
  'cyber-5': cyber_5,
  'cyber-6': cyber_6,
  'cyber-7': cyber_7,
  'cyber-8': cyber_8,
  'cyber-9': cyber_9,
  'cyber-10': cyber_10,
  'cyber-11': cyber_11,
  'cyber-12': cyber_12,
  'cyber-13': cyber_13,
  'cyber-14': cyber_14,
  'cyber-15': cyber_15,
  'fantasy-0': fantasy_0,
  'fantasy-1': fantasy_1,
  'fantasy-2': fantasy_2,
  'fantasy-3': fantasy_3,
  'fantasy-4': fantasy_4,
  'fantasy-5': fantasy_5,
  'fantasy-6': fantasy_6,
  'fantasy-7': fantasy_7,
  'fantasy-8': fantasy_8,
  'fantasy-9': fantasy_9,
  'fantasy-10': fantasy_10,
  'fantasy-11': fantasy_11,
  'fantasy-12': fantasy_12,
  'fantasy-13': fantasy_13,
  'fantasy-14': fantasy_14,
  'fantasy-15': fantasy_15,
  'modern-0': modern_0,
  'modern-1': modern_1,
  'modern-2': modern_2,
  'modern-3': modern_3,
  'modern-4': modern_4,
  'modern-5': modern_5,
  'modern-6': modern_6,
  'modern-7': modern_7,
  'modern-8': modern_8,
  'modern-9': modern_9,
  'modern-10': modern_10,
  'modern-11': modern_11,
  'modern-12': modern_12,
  'modern-13': modern_13,
  'modern-14': modern_14,
  'modern-15': modern_15,
  'sf-0': sf_0,
  'sf-1': sf_1,
  'sf-2': sf_2,
  'sf-3': sf_3,
  'sf-4': sf_4,
  'sf-5': sf_5,
  'sf-6': sf_6,
  'sf-7': sf_7,
  'sf-8': sf_8,
  'sf-9': sf_9,
  'sf-10': sf_10,
  'sf-11': sf_11,
  'sf-12': sf_12,
  'sf-13': sf_13,
  'sf-14': sf_14,
  'sf-15': sf_15,
  'steam-0': steam_0,
  'steam-1': steam_1,
  'steam-2': steam_2,
  'steam-3': steam_3,
  'steam-4': steam_4,
  'steam-5': steam_5,
  'steam-6': steam_6,
  'steam-7': steam_7,
  'steam-8': steam_8,
  'steam-9': steam_9,
  'steam-10': steam_10,
  'steam-11': steam_11,
  'steam-12': steam_12,
  'steam-13': steam_13,
  'steam-14': steam_14,
  'steam-15': steam_15,
}
