import React from 'react';
import realmBackdropUrl from '../assets/images/landing_backdrop_realm_1798537237170.webp';
import hearthBackdropUrl from '../assets/images/landing_backdrop_hearth_1798537583597.webp';
import cabinBackdropUrl from '../assets/images/landing_backdrop_cabin_1798537584444.webp';
import orreryBackdropUrl from '../assets/images/landing_backdrop_orrery_1798537584978.webp';
import citadelBackdropUrl from '../assets/images/landing_citadel_oil_1798807351647.jpg';
import scriptoriumBackdropUrl from '../assets/images/landing_scriptorium_oil_1798807351605.jpg';
import harborBackdropUrl from '../assets/images/landing_harbor_oil_1798807350742.jpg';
import campBackdropUrl from '../assets/images/landing_camp_oil_1798807353354.jpg';
import vaultBackdropUrl from '../assets/images/landing_vault_oil_1798807353025.jpg';

export type LandingBackdropId =
  | 'realm'
  | 'hearth'
  | 'cabin'
  | 'orrery'
  | 'citadel'
  | 'scriptorium'
  | 'harbor'
  | 'camp'
  | 'vault';

export type LandingAmbientScene = 'realm' | 'hearth' | 'cabin' | 'orrery';

export interface LandingBackdropSpec {
  id: LandingBackdropId;
  label: string;
  src: string;
  ambientScene: LandingAmbientScene;
  renderOverlay: () => React.ReactNode;
}

interface FlameDef {
  id: string;
  cx: number;
  baseY: number;
  w: number;
  h: number;
  variant: 'a' | 'b';
  duration: string;
  delay: string;
  haloR: number;
}

interface EmberDef {
  id: string;
  cx: number;
  cy: number;
  r: number;
  duration: string;
  delay: string;
}

interface ParticleDef {
  id: string;
  cx: number;
  cy: number;
  r: number;
  duration: string;
  delay: string;
}

// Verified pixel coordinates against each 1376x768 backdrop image.
const REALM_FLAMES: FlameDef[] = [
  { id: 'r1', cx: 1127, baseY: 74, w: 17, h: 35, variant: 'a', duration: '2.1s', delay: '-0.3s', haloR: 38 },
  { id: 'r2', cx: 1176, baseY: 107, w: 20, h: 35, variant: 'b', duration: '2.65s', delay: '-1.1s', haloR: 42 },
  { id: 'r3', cx: 1185, baseY: 55, w: 18, h: 31, variant: 'a', duration: '1.95s', delay: '-0.7s', haloR: 36 },
  { id: 'r4', cx: 1232, baseY: 60, w: 22, h: 50, variant: 'b', duration: '2.95s', delay: '-1.8s', haloR: 54 },
  { id: 'r5', cx: 1280, baseY: 56, w: 15, h: 34, variant: 'a', duration: '2.4s', delay: '-0.9s', haloR: 38 },
  { id: 'r6', cx: 1287, baseY: 117, w: 21, h: 36, variant: 'b', duration: '2.25s', delay: '-1.5s', haloR: 42 },
  { id: 'r7', cx: 1328, baseY: 97, w: 19, h: 40, variant: 'a', duration: '2.8s', delay: '-0.4s', haloR: 44 },
];

const REALM_EMBERS: EmberDef[] = [
  { id: 're1', cx: 1230, cy: 26, r: 1.5, duration: '4.2s', delay: '-0.6s' },
  { id: 're2', cx: 1182, cy: 36, r: 1.2, duration: '4.9s', delay: '-2.1s' },
  { id: 're3', cx: 1290, cy: 86, r: 1.3, duration: '3.9s', delay: '-1.3s' },
  { id: 're4', cx: 1326, cy: 62, r: 1.1, duration: '4.6s', delay: '-3.0s' },
];

const HEARTH_TONGUES: FlameDef[] = [
  { id: 'h1', cx: 1013, baseY: 427, w: 50, h: 90, variant: 'a', duration: '1.65s', delay: '-0.2s', haloR: 92 },
  { id: 'h2', cx: 1073, baseY: 422, w: 78, h: 128, variant: 'b', duration: '1.9s', delay: '-0.9s', haloR: 120 },
  { id: 'h3', cx: 1128, baseY: 434, w: 56, h: 92, variant: 'a', duration: '1.45s', delay: '-1.3s', haloR: 96 },
  { id: 'h4', cx: 1042, baseY: 440, w: 40, h: 64, variant: 'b', duration: '2.1s', delay: '-0.5s', haloR: 68 },
  { id: 'h5', cx: 1102, baseY: 442, w: 42, h: 68, variant: 'a', duration: '1.75s', delay: '-1.1s', haloR: 72 },
];

const HEARTH_EMBERS: EmberDef[] = [
  { id: 'he1', cx: 1030, cy: 360, r: 1.9, duration: '3.4s', delay: '-0.2s' },
  { id: 'he2', cx: 1068, cy: 332, r: 2.1, duration: '3.9s', delay: '-1.4s' },
  { id: 'he3', cx: 1104, cy: 348, r: 1.6, duration: '3.1s', delay: '-0.8s' },
  { id: 'he4', cx: 1138, cy: 374, r: 1.5, duration: '4.2s', delay: '-2.2s' },
  { id: 'he5', cx: 1054, cy: 392, r: 1.4, duration: '3.7s', delay: '-2.8s' },
  { id: 'he6', cx: 1088, cy: 315, r: 1.3, duration: '4.5s', delay: '-1.9s' },
];

const ORRERY_FLAMES: FlameDef[] = [
  { id: 'o1', cx: 659, baseY: 379, w: 16, h: 36, variant: 'a', duration: '2.25s', delay: '-0.4s', haloR: 38 },
  { id: 'o2', cx: 700, baseY: 379, w: 18, h: 37, variant: 'b', duration: '2.55s', delay: '-1.2s', haloR: 42 },
  { id: 'o3', cx: 730, baseY: 336, w: 16, h: 34, variant: 'a', duration: '2.05s', delay: '-0.8s', haloR: 46 },
  { id: 'o4', cx: 761, baseY: 380, w: 16, h: 38, variant: 'b', duration: '2.75s', delay: '-1.6s', haloR: 40 },
  { id: 'o5', cx: 796, baseY: 384, w: 17, h: 40, variant: 'a', duration: '2.35s', delay: '-0.2s', haloR: 42 },
];

const ORRERY_EMBERS: EmberDef[] = [
  { id: 'oe1', cx: 730, cy: 302, r: 1.4, duration: '4.4s', delay: '-0.7s' },
  { id: 'oe2', cx: 699, cy: 342, r: 1.2, duration: '4.8s', delay: '-2.4s' },
  { id: 'oe3', cx: 762, cy: 344, r: 1.2, duration: '4.1s', delay: '-1.5s' },
];

const ORRERY_STARS: ParticleDef[] = [
  { id: 's1', cx: 1030, cy: 130, r: 1.8, duration: '3.6s', delay: '-0.4s' },
  { id: 's2', cx: 1072, cy: 142, r: 1.4, duration: '4.5s', delay: '-1.9s' },
  { id: 's3', cx: 1044, cy: 172, r: 1.2, duration: '3.1s', delay: '-2.6s' },
  { id: 's4', cx: 958, cy: 256, r: 1.6, duration: '4.2s', delay: '-0.9s' },
  { id: 's5', cx: 1026, cy: 248, r: 1.9, duration: '3.8s', delay: '-1.5s' },
  { id: 's6', cx: 1068, cy: 288, r: 1.5, duration: '4.9s', delay: '-2.2s' },
  { id: 's7', cx: 1138, cy: 242, r: 1.7, duration: '3.4s', delay: '-0.2s' },
  { id: 's8', cx: 1152, cy: 312, r: 1.4, duration: '4.3s', delay: '-3.1s' },
  { id: 's9', cx: 1018, cy: 344, r: 1.3, duration: '3.9s', delay: '-1.2s' },
  { id: 's10', cx: 966, cy: 332, r: 1.5, duration: '5.1s', delay: '-2.8s' },
];

// Citadel Ramparts (1376x768)
const CITADEL_FLAMES: FlameDef[] = [
  { id: 'ct1', cx: 641, baseY: 538, w: 28, h: 56, variant: 'a', duration: '1.7s', delay: '-0.4s', haloR: 60 },
  { id: 'ct2', cx: 652, baseY: 542, w: 42, h: 80, variant: 'b', duration: '1.95s', delay: '-1.1s', haloR: 92 },
  { id: 'ct3', cx: 664, baseY: 539, w: 26, h: 52, variant: 'a', duration: '1.55s', delay: '-0.8s', haloR: 56 },
  { id: 'ct4', cx: 1232, baseY: 598, w: 32, h: 70, variant: 'b', duration: '1.8s', delay: '-0.2s', haloR: 76 },
  { id: 'ct5', cx: 1247, baseY: 604, w: 50, h: 108, variant: 'a', duration: '2.05s', delay: '-1.3s', haloR: 118 },
  { id: 'ct6', cx: 1262, baseY: 599, w: 30, h: 66, variant: 'b', duration: '1.6s', delay: '-0.7s', haloR: 72 },
];

const CITADEL_EMBERS: EmberDef[] = [
  { id: 'cte1', cx: 646, cy: 482, r: 1.8, duration: '3.6s', delay: '-0.3s' },
  { id: 'cte2', cx: 659, cy: 468, r: 1.5, duration: '4.1s', delay: '-1.7s' },
  { id: 'cte3', cx: 652, cy: 454, r: 1.2, duration: '4.6s', delay: '-2.9s' },
  { id: 'cte4', cx: 1238, cy: 520, r: 2.0, duration: '3.4s', delay: '-0.6s' },
  { id: 'cte5', cx: 1255, cy: 502, r: 1.6, duration: '4.0s', delay: '-1.9s' },
  { id: 'cte6', cx: 1244, cy: 486, r: 1.3, duration: '4.5s', delay: '-2.5s' },
];

const CITADEL_TOWN_LIGHTS: ParticleDef[] = [
  { id: 'ctl1', cx: 1141, cy: 485, r: 2.1, duration: '3.4s', delay: '-0.2s' },
  { id: 'ctl2', cx: 1040, cy: 475, r: 1.9, duration: '4.2s', delay: '-1.4s' },
  { id: 'ctl3', cx: 1191, cy: 491, r: 2.0, duration: '3.9s', delay: '-2.1s' },
  { id: 'ctl4', cx: 1095, cy: 468, r: 1.8, duration: '4.6s', delay: '-0.8s' },
  { id: 'ctl5', cx: 1175, cy: 453, r: 2.0, duration: '3.2s', delay: '-1.8s' },
];

// Royal Scriptorium (1376x768)
const SCRIPTORIUM_STARS: ParticleDef[] = [
  { id: 'ss1', cx: 1077, cy: 202, r: 1.6, duration: '3.6s', delay: '-0.4s' },
  { id: 'ss2', cx: 1157, cy: 301, r: 1.4, duration: '4.4s', delay: '-1.8s' },
  { id: 'ss3', cx: 1108, cy: 418, r: 1.5, duration: '3.2s', delay: '-2.5s' },
  { id: 'ss4', cx: 1021, cy: 288, r: 1.7, duration: '4.8s', delay: '-0.9s' },
  { id: 'ss5', cx: 1059, cy: 294, r: 1.3, duration: '3.9s', delay: '-1.5s' },
  { id: 'ss6', cx: 1140, cy: 129, r: 1.5, duration: '4.1s', delay: '-2.2s' },
  { id: 'ss7', cx: 1020, cy: 131, r: 1.4, duration: '3.5s', delay: '-0.7s' },
  { id: 'ss8', cx: 994, cy: 325, r: 1.3, duration: '4.6s', delay: '-3.0s' },
];

const SCRIPTORIUM_DUST: ParticleDef[] = [
  { id: 'sd1', cx: 882, cy: 312, r: 1.5, duration: '7.2s', delay: '-0.8s' },
  { id: 'sd2', cx: 848, cy: 356, r: 1.2, duration: '8.4s', delay: '-3.1s' },
  { id: 'sd3', cx: 806, cy: 394, r: 1.6, duration: '6.8s', delay: '-1.9s' },
  { id: 'sd4', cx: 762, cy: 434, r: 1.3, duration: '9.1s', delay: '-4.6s' },
  { id: 'sd5', cx: 724, cy: 468, r: 1.1, duration: '7.9s', delay: '-2.4s' },
  { id: 'sd6', cx: 928, cy: 278, r: 1.4, duration: '8.6s', delay: '-5.2s' },
  { id: 'sd7', cx: 896, cy: 424, r: 1.4, duration: '6.5s', delay: '-1.2s' },
  { id: 'sd8', cx: 934, cy: 436, r: 1.2, duration: '7.6s', delay: '-3.9s' },
  { id: 'sd9', cx: 868, cy: 454, r: 1.3, duration: '8.0s', delay: '-2.7s' },
  { id: 'sd10', cx: 834, cy: 326, r: 1.1, duration: '9.4s', delay: '-6.0s' },
];

// Lantern Harbor (1376x768)
const HARBOR_RAIN: Array<{ id: string; x: number; y: number; len: number; duration: string; delay: string }> = [
  { id: 'hr1', x: 520, y: 20, len: 54, duration: '1.35s', delay: '-0.1s' },
  { id: 'hr2', x: 615, y: 120, len: 62, duration: '1.15s', delay: '-0.6s' },
  { id: 'hr3', x: 710, y: -30, len: 48, duration: '1.45s', delay: '-0.9s' },
  { id: 'hr4', x: 790, y: 90, len: 68, duration: '1.2s', delay: '-0.3s' },
  { id: 'hr5', x: 865, y: -10, len: 52, duration: '1.3s', delay: '-1.0s' },
  { id: 'hr6', x: 945, y: 60, len: 64, duration: '1.1s', delay: '-0.5s' },
  { id: 'hr7', x: 1020, y: -40, len: 56, duration: '1.4s', delay: '-0.75s' },
  { id: 'hr8', x: 1095, y: 110, len: 70, duration: '1.18s', delay: '-0.25s' },
  { id: 'hr9', x: 1175, y: 10, len: 50, duration: '1.32s', delay: '-0.85s' },
  { id: 'hr10', x: 1245, y: 140, len: 66, duration: '1.22s', delay: '-0.45s' },
  { id: 'hr11', x: 1325, y: -20, len: 58, duration: '1.38s', delay: '-1.15s' },
  { id: 'hr12', x: 665, y: 210, len: 60, duration: '1.26s', delay: '-0.55s' },
  { id: 'hr13', x: 905, y: 185, len: 54, duration: '1.42s', delay: '-0.95s' },
  { id: 'hr14', x: 1135, y: 235, len: 62, duration: '1.16s', delay: '-0.18s' },
  { id: 'hr15', x: 1290, y: 195, len: 56, duration: '1.28s', delay: '-0.7s' },
  { id: 'hr16', x: 750, y: 260, len: 52, duration: '1.36s', delay: '-1.05s' },
];

const HARBOR_WATER_RIPPLES: Array<{ id: string; cx: number; cy: number; rx: number; ry: number; duration: string; delay: string }> = [
  { id: 'hw1', cx: 1238, cy: 462, rx: 30, ry: 5, duration: '2.9s', delay: '-0.2s' },
  { id: 'hw2', cx: 1234, cy: 479, rx: 42, ry: 6, duration: '3.5s', delay: '-1.1s' },
  { id: 'hw3', cx: 1240, cy: 496, rx: 32, ry: 4, duration: '3.1s', delay: '-1.9s' },
  { id: 'hw4', cx: 902, cy: 590, rx: 48, ry: 7, duration: '3.4s', delay: '-0.5s' },
  { id: 'hw5', cx: 896, cy: 618, rx: 60, ry: 8, duration: '2.8s', delay: '-1.5s' },
  { id: 'hw6', cx: 908, cy: 646, rx: 40, ry: 6, duration: '3.7s', delay: '-2.2s' },
];

// Siege Camp (1376x768)
const CAMP_FLAMES: FlameDef[] = [
  { id: 'cm1', cx: 1036, baseY: 544, w: 36, h: 74, variant: 'a', duration: '1.6s', delay: '-0.3s', haloR: 72 },
  { id: 'cm2', cx: 1058, baseY: 546, w: 54, h: 118, variant: 'b', duration: '1.85s', delay: '-1.0s', haloR: 122 },
  { id: 'cm3', cx: 1080, baseY: 545, w: 34, h: 72, variant: 'a', duration: '1.48s', delay: '-0.7s', haloR: 70 },
];

const CAMP_EMBERS: EmberDef[] = [
  { id: 'cme1', cx: 1044, cy: 454, r: 1.9, duration: '3.2s', delay: '-0.2s' },
  { id: 'cme2', cx: 1062, cy: 432, r: 2.1, duration: '3.7s', delay: '-1.1s' },
  { id: 'cme3', cx: 1076, cy: 462, r: 1.6, duration: '3.0s', delay: '-0.7s' },
  { id: 'cme4', cx: 1052, cy: 418, r: 1.4, duration: '4.1s', delay: '-2.0s' },
  { id: 'cme5', cx: 1068, cy: 444, r: 1.6, duration: '3.5s', delay: '-2.6s' },
  { id: 'cme6', cx: 1036, cy: 472, r: 1.3, duration: '4.3s', delay: '-1.5s' },
];

const CAMP_DISTANT_FIRES: ParticleDef[] = [
  { id: 'cdf1', cx: 823, cy: 451, r: 2.2, duration: '2.9s', delay: '-0.4s' },
  { id: 'cdf2', cx: 790, cy: 466, r: 1.9, duration: '3.5s', delay: '-1.2s' },
  { id: 'cdf3', cx: 860, cy: 462, r: 2.0, duration: '3.8s', delay: '-2.0s' },
  { id: 'cdf4', cx: 842, cy: 456, r: 1.8, duration: '3.2s', delay: '-0.9s' },
  { id: 'cdf5', cx: 772, cy: 462, r: 1.8, duration: '4.0s', delay: '-1.6s' },
];

const CAMP_STARS: ParticleDef[] = [
  { id: 'cs1', cx: 620, cy: 64, r: 1.3, duration: '3.8s', delay: '-0.5s' },
  { id: 'cs2', cx: 718, cy: 48, r: 1.6, duration: '4.4s', delay: '-1.8s' },
  { id: 'cs3', cx: 794, cy: 86, r: 1.2, duration: '3.2s', delay: '-2.4s' },
  { id: 'cs4', cx: 1012, cy: 52, r: 1.5, duration: '4.9s', delay: '-0.9s' },
  { id: 'cs5', cx: 1092, cy: 78, r: 1.4, duration: '3.6s', delay: '-1.3s' },
  { id: 'cs6', cx: 1188, cy: 68, r: 1.7, duration: '4.1s', delay: '-2.9s' },
  { id: 'cs7', cx: 1272, cy: 52, r: 1.2, duration: '3.9s', delay: '-1.7s' },
];

const CAMP_SNOW: ParticleDef[] = [
  { id: 'sn1', cx: 530, cy: 30, r: 1.8, duration: '9.5s', delay: '-0.5s' },
  { id: 'sn2', cx: 640, cy: 110, r: 1.4, duration: '11.2s', delay: '-3.4s' },
  { id: 'sn3', cx: 720, cy: 50, r: 2.0, duration: '8.8s', delay: '-6.1s' },
  { id: 'sn4', cx: 810, cy: 160, r: 1.5, duration: '10.6s', delay: '-1.9s' },
  { id: 'sn5', cx: 900, cy: 20, r: 1.9, duration: '9.2s', delay: '-4.8s' },
  { id: 'sn6', cx: 985, cy: 190, r: 1.3, duration: '12.0s', delay: '-2.7s' },
  { id: 'sn7', cx: 1070, cy: 80, r: 2.1, duration: '8.4s', delay: '-5.5s' },
  { id: 'sn8', cx: 1150, cy: 210, r: 1.5, duration: '10.2s', delay: '-0.9s' },
  { id: 'sn9', cx: 1245, cy: 60, r: 1.7, duration: '9.8s', delay: '-7.2s' },
  { id: 'sn10', cx: 1320, cy: 150, r: 1.4, duration: '11.4s', delay: '-3.9s' },
  { id: 'sn11', cx: 590, cy: 280, r: 1.6, duration: '10.0s', delay: '-5.0s' },
  { id: 'sn12', cx: 860, cy: 310, r: 1.8, duration: '9.0s', delay: '-2.2s' },
  { id: 'sn13', cx: 1110, cy: 295, r: 1.5, duration: '10.8s', delay: '-6.8s' },
  { id: 'sn14', cx: 1280, cy: 330, r: 2.0, duration: '8.6s', delay: '-1.4s' },
];

// Crown Treasury (1376x768)
const VAULT_FLAMES: FlameDef[] = [
  { id: 'vf1', cx: 996, baseY: 208, w: 26, h: 64, variant: 'a', duration: '1.85s', delay: '-0.3s', haloR: 68 },
  { id: 'vf2', cx: 1005, baseY: 211, w: 38, h: 92, variant: 'b', duration: '2.15s', delay: '-1.1s', haloR: 108 },
  { id: 'vf3', cx: 1221, baseY: 209, w: 26, h: 64, variant: 'b', duration: '1.7s', delay: '-0.5s', haloR: 68 },
  { id: 'vf4', cx: 1230, baseY: 212, w: 40, h: 96, variant: 'a', duration: '2.0s', delay: '-1.4s', haloR: 112 },
];

const VAULT_EMBERS: EmberDef[] = [
  { id: 've1', cx: 998, cy: 134, r: 1.7, duration: '3.8s', delay: '-0.4s' },
  { id: 've2', cx: 1012, cy: 118, r: 1.4, duration: '4.4s', delay: '-1.8s' },
  { id: 've3', cx: 1222, cy: 132, r: 1.9, duration: '3.5s', delay: '-0.7s' },
  { id: 've4', cx: 1236, cy: 118, r: 1.5, duration: '4.1s', delay: '-2.1s' },
  { id: 've5', cx: 1228, cy: 106, r: 1.3, duration: '4.7s', delay: '-3.0s' },
];

const VAULT_GLINTS: ParticleDef[] = [
  { id: 'vg1', cx: 939, cy: 413, r: 5.5, duration: '5.4s', delay: '-0.6s' },
  { id: 'vg2', cx: 1155, cy: 591, r: 5.2, duration: '6.2s', delay: '-2.5s' },
  { id: 'vg3', cx: 1273, cy: 690, r: 4.8, duration: '5.8s', delay: '-3.9s' },
  { id: 'vg4', cx: 1108, cy: 674, r: 4.5, duration: '6.5s', delay: '-1.4s' },
  { id: 'vg5', cx: 1273, cy: 582, r: 4.8, duration: '5.1s', delay: '-3.2s' },
  { id: 'vg6', cx: 1231, cy: 401, r: 4.4, duration: '6.8s', delay: '-4.6s' },
  { id: 'vg7', cx: 1219, cy: 562, r: 4.6, duration: '5.6s', delay: '-2.0s' },
  { id: 'vg8', cx: 1321, cy: 524, r: 4.2, duration: '6.0s', delay: '-0.9s' },
];

const VAULT_DUST: ParticleDef[] = [
  { id: 'vd1', cx: 880, cy: 380, r: 1.4, duration: '8.2s', delay: '-0.7s' },
  { id: 'vd2', cx: 1005, cy: 310, r: 1.2, duration: '7.5s', delay: '-2.8s' },
  { id: 'vd3', cx: 1135, cy: 345, r: 1.5, duration: '9.0s', delay: '-4.5s' },
  { id: 'vd4', cx: 1210, cy: 475, r: 1.2, duration: '7.8s', delay: '-1.6s' },
  { id: 'vd5', cx: 790, cy: 510, r: 1.3, duration: '8.6s', delay: '-3.7s' },
  { id: 'vd6', cx: 1045, cy: 520, r: 1.4, duration: '7.2s', delay: '-5.2s' },
];

function SharedFlameDefs() {
  return (
    <defs>
      <radialGradient id="warroom-ambient-glow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffcf78" stopOpacity="0.65" />
        <stop offset="35%" stopColor="#f59e0b" stopOpacity="0.28" />
        <stop offset="72%" stopColor="#b45309" stopOpacity="0.08" />
        <stop offset="100%" stopColor="#b45309" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="candle-halo-grad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#fff4d6" stopOpacity="0.88" />
        <stop offset="34%" stopColor="#fbbf24" stopOpacity="0.46" />
        <stop offset="70%" stopColor="#d97706" stopOpacity="0.12" />
        <stop offset="100%" stopColor="#d97706" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="hearth-fire-wash" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#ffedd5" stopOpacity="0.58" />
        <stop offset="32%" stopColor="#f97316" stopOpacity="0.3" />
        <stop offset="70%" stopColor="#9a3412" stopOpacity="0.1" />
        <stop offset="100%" stopColor="#9a3412" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="cabin-mist-grad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.24" />
        <stop offset="55%" stopColor="#64748b" stopOpacity="0.1" />
        <stop offset="100%" stopColor="#334155" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="moon-halo-grad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#e0f2fe" stopOpacity="0.48" />
        <stop offset="40%" stopColor="#93c5fd" stopOpacity="0.18" />
        <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
      </radialGradient>
      <linearGradient id="scriptorium-moonbeam" x1="100%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#dbeafe" stopOpacity="0.28" />
        <stop offset="55%" stopColor="#93c5fd" stopOpacity="0.12" />
        <stop offset="100%" stopColor="#93c5fd" stopOpacity="0" />
      </linearGradient>
      <linearGradient id="candle-flame-outer" x1="50%" y1="100%" x2="50%" y2="0%">
        <stop offset="0%" stopColor="#ea580c" stopOpacity="0.88" />
        <stop offset="38%" stopColor="#f59e0b" stopOpacity="0.95" />
        <stop offset="78%" stopColor="#fde047" stopOpacity="0.92" />
        <stop offset="100%" stopColor="#fffbeb" stopOpacity="0.4" />
      </linearGradient>
      <linearGradient id="candle-flame-core" x1="50%" y1="100%" x2="50%" y2="0%">
        <stop offset="0%" stopColor="#fde68a" stopOpacity="0.95" />
        <stop offset="65%" stopColor="#ffffff" stopOpacity="0.98" />
        <stop offset="100%" stopColor="#fef9c3" stopOpacity="0.7" />
      </linearGradient>
      <filter id="candle-soft-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="2.6" />
      </filter>
      <filter id="hearth-soft-blur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="5.2" />
      </filter>
    </defs>
  );
}

function renderFlameGroup(f: FlameDef, blurId: string, outerOpacity = 0.72) {
  const halfW = f.w * 0.5;
  const outerPath = `M ${f.cx} ${f.baseY} C ${f.cx - halfW} ${f.baseY - f.h * 0.28}, ${f.cx - halfW * 0.62} ${f.baseY - f.h * 0.72}, ${f.cx} ${f.baseY - f.h} C ${f.cx + halfW * 0.62} ${f.baseY - f.h * 0.72}, ${f.cx + halfW} ${f.baseY - f.h * 0.28}, ${f.cx} ${f.baseY} Z`;
  const coreW = halfW * 0.48;
  const corePath = `M ${f.cx} ${f.baseY - 2} C ${f.cx - coreW} ${f.baseY - f.h * 0.24}, ${f.cx - coreW * 0.55} ${f.baseY - f.h * 0.52}, ${f.cx} ${f.baseY - f.h * 0.68} C ${f.cx + coreW * 0.55} ${f.baseY - f.h * 0.52}, ${f.cx + coreW} ${f.baseY - f.h * 0.24}, ${f.cx} ${f.baseY - 2} Z`;
  return (
    <g key={f.id}>
      <circle
        cx={f.cx}
        cy={f.baseY - f.h * 0.48}
        r={f.haloR}
        fill="url(#candle-halo-grad)"
        className="candle-halo"
        style={{ animationDuration: `${parseFloat(f.duration) + 0.9}s`, animationDelay: f.delay }}
      />
      <g
        className={f.variant === 'a' ? 'candle-flame-a' : 'candle-flame-b'}
        style={{ animationDuration: f.duration, animationDelay: f.delay }}
      >
        <path d={outerPath} fill="url(#candle-flame-outer)" filter={`url(#${blurId})`} />
        <path d={outerPath} fill="url(#candle-flame-outer)" opacity={outerOpacity} />
        <path d={corePath} fill="url(#candle-flame-core)" />
      </g>
    </g>
  );
}

function renderGlintStar(g: ParticleDef) {
  const s = g.r;
  const d = `M ${g.cx} ${g.cy - s} L ${g.cx + s * 0.24} ${g.cy - s * 0.24} L ${g.cx + s} ${g.cy} L ${g.cx + s * 0.24} ${g.cy + s * 0.24} L ${g.cx} ${g.cy + s} L ${g.cx - s * 0.24} ${g.cy + s * 0.24} L ${g.cx - s} ${g.cy} L ${g.cx - s * 0.24} ${g.cy - s * 0.24} Z`;
  return (
    <g
      key={g.id}
      className="backdrop-glint"
      style={{ animationDuration: g.duration, animationDelay: g.delay }}
    >
      <circle cx={g.cx} cy={g.cy} r={s * 1.4} fill="#fde68a" opacity="0.22" />
      <path d={d} fill="#fef3c7" />
    </g>
  );
}

export const LANDING_BACKDROPS: readonly LandingBackdropSpec[] = [
  {
    id: 'realm',
    label: 'War Room',
    src: realmBackdropUrl,
    ambientScene: 'realm',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        <ellipse
          cx="1215"
          cy="185"
          rx="390"
          ry="290"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
        />
        <ellipse
          cx="1020"
          cy="390"
          rx="340"
          ry="230"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '4.9s', animationDelay: '-1.6s', opacity: 0.22 }}
        />
        {REALM_FLAMES.map((f) => renderFlameGroup(f, 'candle-soft-blur'))}
        {REALM_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fde68a"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'hearth',
    label: 'Hearthside Study',
    src: hearthBackdropUrl,
    ambientScene: 'hearth',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Warm firelight dancing across the stone mantle, map, and pewter goblet */}
        <ellipse
          cx="1075"
          cy="390"
          rx="420"
          ry="280"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.7s' }}
        />
        <ellipse
          cx="920"
          cy="565"
          rx="380"
          ry="190"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.3s', animationDelay: '-1.2s', opacity: 0.26 }}
        />
        {HEARTH_TONGUES.map((f) => renderFlameGroup(f, 'hearth-soft-blur', 0.48))}
        {HEARTH_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fdba74"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'cabin',
    label: "Admiral's Cabin",
    src: cabinBackdropUrl,
    ambientScene: 'cabin',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Drifting sea-mist across the moonlit stern windows */}
        <ellipse
          cx="1160"
          cy="265"
          rx="210"
          ry="58"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
        />
        <ellipse
          cx="1230"
          cy="325"
          rx="185"
          ry="42"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '14s', animationDelay: '-5s', opacity: 0.7 }}
        />
        {/* Warm gimbaled lantern glow over the sea chart and spyglass */}
        <ellipse
          cx="972"
          cy="235"
          rx="290"
          ry="240"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.6s' }}
        />
        <ellipse
          cx="970"
          cy="525"
          rx="320"
          ry="165"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '4.4s', animationDelay: '-1.4s', opacity: 0.24 }}
        />
        {renderFlameGroup(
          {
            id: 'cb1',
            cx: 972,
            baseY: 222,
            w: 28,
            h: 36,
            variant: 'b',
            duration: '2.5s',
            delay: '-0.6s',
            haloR: 62,
          },
          'hearth-soft-blur',
          0.55
        )}
        <circle cx="972" cy="202" r="24" fill="url(#candle-halo-grad)" className="candle-halo" />
      </svg>
    ),
  },
  {
    id: 'orrery',
    label: 'Royal Observatory',
    src: orreryBackdropUrl,
    ambientScene: 'orrery',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Twinkling stars visible through the gothic tower window */}
        {ORRERY_STARS.map((s) => (
          <g
            key={s.id}
            className="star-twinkle"
            style={{ animationDuration: s.duration, animationDelay: s.delay }}
          >
            <circle cx={s.cx} cy={s.cy} r={s.r * 2.4} fill="#bfdbfe" opacity="0.28" />
            <circle cx={s.cx} cy={s.cy} r={s.r} fill="#eff6ff" />
          </g>
        ))}
        {/* Warm candlelight washing over the brass armillary sphere & chronicle tomes */}
        <ellipse
          cx="730"
          cy="395"
          rx="320"
          ry="230"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.9s' }}
        />
        <ellipse
          cx="980"
          cy="565"
          rx="310"
          ry="165"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '5.1s', animationDelay: '-1.9s', opacity: 0.2 }}
        />
        {ORRERY_FLAMES.map((f) => renderFlameGroup(f, 'candle-soft-blur'))}
        {ORRERY_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fde68a"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'citadel',
    label: 'Citadel Ramparts',
    src: citadelBackdropUrl,
    ambientScene: 'orrery',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Moon haze breathing softly above the mountain ridge */}
        <circle
          cx="1126"
          cy="121"
          r="155"
          fill="url(#moon-halo-grad)"
          className="backdrop-beam-pulse"
          style={{ animationDuration: '7.5s' }}
        />
        {/* Drifting valley mist behind the walled town */}
        <ellipse
          cx="910"
          cy="435"
          rx="250"
          ry="58"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '16s' }}
        />
        <ellipse
          cx="1095"
          cy="550"
          rx="250"
          ry="52"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '19s', animationDelay: '-6s', opacity: 0.65 }}
        />
        {/* Distant walled town window lights */}
        {CITADEL_TOWN_LIGHTS.map((l) => (
          <g
            key={l.id}
            className="star-twinkle"
            style={{ animationDuration: l.duration, animationDelay: l.delay }}
          >
            <circle cx={l.cx} cy={l.cy} r={l.r * 2.5} fill="#f59e0b" opacity="0.28" />
            <circle cx={l.cx} cy={l.cy} r={l.r} fill="#fef3c7" />
          </g>
        ))}
        {/* Warm firelight dancing across the stone battlements */}
        <ellipse
          cx="652"
          cy="535"
          rx="240"
          ry="160"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.9s' }}
        />
        <ellipse
          cx="1247"
          cy="595"
          rx="260"
          ry="175"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.4s', animationDelay: '-1.0s' }}
        />
        {CITADEL_FLAMES.map((f) => renderFlameGroup(f, 'hearth-soft-blur', 0.52))}
        {CITADEL_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fdba74"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'scriptorium',
    label: 'Royal Scriptorium',
    src: scriptoriumBackdropUrl,
    ambientScene: 'hearth',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Twinkling stars visible through the gothic scriptorium window */}
        {SCRIPTORIUM_STARS.map((s) => (
          <g
            key={s.id}
            className="star-twinkle"
            style={{ animationDuration: s.duration, animationDelay: s.delay }}
          >
            <circle cx={s.cx} cy={s.cy} r={s.r * 2.2} fill="#bfdbfe" opacity="0.28" />
            <circle cx={s.cx} cy={s.cy} r={s.r} fill="#eff6ff" />
          </g>
        ))}
        {/* Soft diagonal moonlight shaft through the gothic lancet window */}
        <polygon
          points="890,230 990,285 785,560 650,510"
          fill="url(#scriptorium-moonbeam)"
          className="backdrop-beam-pulse"
        />
        {/* Warm oil-lamp glow bathing the open chronicle and sealed scrolls */}
        <ellipse
          cx="903"
          cy="472"
          rx="270"
          ry="195"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.6s' }}
        />
        <ellipse
          cx="985"
          cy="595"
          rx="290"
          ry="135"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '4.7s', animationDelay: '-1.5s', opacity: 0.24 }}
        />
        {renderFlameGroup(
          {
            id: 'sc1',
            cx: 903,
            baseY: 492,
            w: 24,
            h: 68,
            variant: 'a',
            duration: '2.4s',
            delay: '-0.5s',
            haloR: 74,
          },
          'hearth-soft-blur',
          0.56
        )}
        {/* Floating golden dust motes inside the moonbeam and lamp glow */}
        {SCRIPTORIUM_DUST.map((d) => (
          <circle
            key={d.id}
            cx={d.cx}
            cy={d.cy}
            r={d.r}
            fill="#fef3c7"
            className="backdrop-dust-drift"
            style={{ animationDuration: d.duration, animationDelay: d.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'harbor',
    label: 'Lantern Harbor',
    src: harborBackdropUrl,
    ambientScene: 'cabin',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Rolling harbor mist along the waterline */}
        <ellipse
          cx="920"
          cy="435"
          rx="290"
          ry="52"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '17s' }}
        />
        <ellipse
          cx="1195"
          cy="415"
          rx="220"
          ry="46"
          fill="url(#cabin-mist-grad)"
          className="cabin-mist-drift"
          style={{ animationDuration: '14s', animationDelay: '-4.5s', opacity: 0.72 }}
        />
        {/* Warm glow from the hanging timber lantern, wet cobbles & galleon stern */}
        <ellipse
          cx="908"
          cy="268"
          rx="235"
          ry="190"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.4s' }}
        />
        <ellipse
          cx="900"
          cy="618"
          rx="185"
          ry="105"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.9s', animationDelay: '-1.3s', opacity: 0.28 }}
        />
        <ellipse
          cx="1233"
          cy="345"
          rx="125"
          ry="68"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '4.5s', animationDelay: '-2.1s', opacity: 0.34 }}
        />
        {renderFlameGroup(
          {
            id: 'hb1',
            cx: 908,
            baseY: 284,
            w: 22,
            h: 44,
            variant: 'b',
            duration: '2.6s',
            delay: '-0.8s',
            haloR: 76,
          },
          'hearth-soft-blur',
          0.52
        )}
        <circle
          cx="1255"
          cy="277"
          r="30"
          fill="url(#candle-halo-grad)"
          className="candle-halo"
          style={{ animationDuration: '3.3s', animationDelay: '-0.5s' }}
        />
        {/* Rippling amber reflections on the harbor water and wet cobblestones */}
        {HARBOR_WATER_RIPPLES.map((r) => (
          <ellipse
            key={r.id}
            cx={r.cx}
            cy={r.cy}
            rx={r.rx}
            ry={r.ry}
            fill="#fbbf24"
            opacity="0.32"
            className="backdrop-water-shimmer"
            style={{ animationDuration: r.duration, animationDelay: r.delay }}
          />
        ))}
        {/* Soft diagonal harbor rain streaks */}
        {HARBOR_RAIN.map((d) => (
          <line
            key={d.id}
            x1={d.x}
            y1={d.y}
            x2={d.x - 10}
            y2={d.y + d.len}
            stroke="#cbd5e1"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.36"
            className="backdrop-rain-fall"
            style={{ animationDuration: d.duration, animationDelay: d.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'camp',
    label: 'Siege Camp',
    src: campBackdropUrl,
    ambientScene: 'hearth',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Crescent moon soft halo & twinkling high mountain stars */}
        <circle
          cx="892"
          cy="108"
          r="122"
          fill="url(#moon-halo-grad)"
          className="backdrop-beam-pulse"
          style={{ animationDuration: '8s' }}
        />
        {CAMP_STARS.map((s) => (
          <g
            key={s.id}
            className="star-twinkle"
            style={{ animationDuration: s.duration, animationDelay: s.delay }}
          >
            <circle cx={s.cx} cy={s.cy} r={s.r * 2.2} fill="#bfdbfe" opacity="0.26" />
            <circle cx={s.cx} cy={s.cy} r={s.r} fill="#eff6ff" />
          </g>
        ))}
        {/* Distant army campfires twinkling across the snowy valley */}
        {CAMP_DISTANT_FIRES.map((f) => (
          <g
            key={f.id}
            className="star-twinkle"
            style={{ animationDuration: f.duration, animationDelay: f.delay }}
          >
            <circle cx={f.cx} cy={f.cy} r={f.r * 3.0} fill="#f97316" opacity="0.28" />
            <circle cx={f.cx} cy={f.cy} r={f.r} fill="#fde68a" />
          </g>
        ))}
        {/* Warm roaring firelight spilling across the snowy ridge and supply crates */}
        <ellipse
          cx="1058"
          cy="525"
          rx="340"
          ry="225"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.5s' }}
        />
        {CAMP_FLAMES.map((f) => renderFlameGroup(f, 'hearth-soft-blur', 0.54))}
        {CAMP_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fdba74"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
        {/* Gentle drifting winter snowfall */}
        {CAMP_SNOW.map((s) => (
          <circle
            key={s.id}
            cx={s.cx}
            cy={s.cy}
            r={s.r}
            fill="#e2e8f0"
            className="backdrop-snow-fall"
            style={{ animationDuration: s.duration, animationDelay: s.delay }}
          />
        ))}
      </svg>
    ),
  },
  {
    id: 'vault',
    label: 'Crown Treasury',
    src: vaultBackdropUrl,
    ambientScene: 'realm',
    renderOverlay: () => (
      <svg
        viewBox="0 0 1376 768"
        className="pointer-events-none absolute inset-0 h-full w-full mix-blend-screen"
        aria-hidden="true"
      >
        <SharedFlameDefs />
        {/* Dancing torchlight washing across the central pillar, shield pedestal, and treasure */}
        <ellipse
          cx="1005"
          cy="215"
          rx="290"
          ry="225"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.8s' }}
        />
        <ellipse
          cx="1230"
          cy="215"
          rx="290"
          ry="230"
          fill="url(#hearth-fire-wash)"
          className="candle-room-glow"
          style={{ animationDuration: '2.3s', animationDelay: '-1.1s' }}
        />
        <ellipse
          cx="1115"
          cy="525"
          rx="340"
          ry="190"
          fill="url(#warroom-ambient-glow)"
          className="candle-room-glow"
          style={{ animationDuration: '3.9s', animationDelay: '-1.8s', opacity: 0.25 }}
        />
        {VAULT_FLAMES.map((f) => renderFlameGroup(f, 'hearth-soft-blur', 0.56))}
        {VAULT_EMBERS.map((e) => (
          <circle
            key={e.id}
            cx={e.cx}
            cy={e.cy}
            r={e.r}
            fill="#fde68a"
            className="candle-ember"
            style={{ animationDuration: e.duration, animationDelay: e.delay }}
          />
        ))}
        {/* Occasional glints across the royal scepter, goblets, and gold piles */}
        {VAULT_GLINTS.map(renderGlintStar)}
        {/* Floating golden dust motes */}
        {VAULT_DUST.map((d) => (
          <circle
            key={d.id}
            cx={d.cx}
            cy={d.cy}
            r={d.r}
            fill="#fde68a"
            className="backdrop-dust-drift"
            style={{ animationDuration: d.duration, animationDelay: d.delay }}
          />
        ))}
      </svg>
    ),
  },
];

export function pickRandomLandingBackdropId(excludeId?: LandingBackdropId): LandingBackdropId {
  const candidates = excludeId
    ? LANDING_BACKDROPS.filter((b) => b.id !== excludeId)
    : [...LANDING_BACKDROPS];
  const idx = Math.floor(Math.random() * candidates.length);
  return candidates[idx]?.id ?? 'realm';
}

export function getNextLandingBackdropId(currentId: LandingBackdropId): LandingBackdropId {
  const idx = LANDING_BACKDROPS.findIndex((b) => b.id === currentId);
  return LANDING_BACKDROPS[(idx + 1) % LANDING_BACKDROPS.length].id;
}

export function getLandingBackdropSpec(id: LandingBackdropId): LandingBackdropSpec {
  return LANDING_BACKDROPS.find((b) => b.id === id) ?? LANDING_BACKDROPS[0];
}
