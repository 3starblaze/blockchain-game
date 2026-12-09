import { extend } from "@pixi/react";
import { Container, Graphics, Sprite, Text } from "pixi.js";

/** Pixi React can render only the classes that are passed to `extend`. */
extend({ Container, Graphics, Sprite, Text });
