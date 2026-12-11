import { WFRP4eCharacterCreation } from "../apps/chargen/v2/character-creation.js";

export default function() {
  Hooks.on("renderActorDirectory", async (app, html) =>
  {
      let button = document.createElement("button");
      button.textContent = game.i18n.localize("BUTTON.CharacterCreation");
      button.classList.add("character-creation");

      button.onclick = () => {WFRP4eCharacterCreation.start();}
      let div = document.createElement("div");
      div.classList.add("action-buttons", "flexrow")
      div.appendChild(button);
      html.querySelector(".header-actions").insertAdjacentElement("afterend", div)
  })
}
