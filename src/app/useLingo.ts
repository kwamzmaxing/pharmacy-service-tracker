// The words that change for people outside pharmacy (lib/loadout.ts lingo), for the signed-in user.
import { lingo } from "@/lib/loadout"
import { useApp } from "./ctx"

export const useLingo = () => lingo(useApp().data.profile)
