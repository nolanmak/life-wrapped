import { BAR } from "./music.mjs";

const BARS = { intro: 1, numbers: 2, outro: 3 };
// A photo lands every two beats. Words alone, or one clip, need longer to take in.
export const PHOTO = BAR / 2;
export const barsFor = ({ type = "moment", media = [] }) => BARS[type] ?? (!media.length || (media.length === 1 && media[0].type === "video") ? 2 : Math.ceil(media.length / 2));
