import WFRPEffectMessageMixin from "./effect-message.js";
import TestWFRP5e from "../../system/rolls/5e/test-wfrp5e.js";
import { MagicUseMessageModel5e } from "./magic5e.js";

export class WFRP5eTestMessageModel extends WFRPEffectMessageMixin(WarhammerTestMessageModel)
{
    get test() 
    {
        return TestWFRP5e.recreate(this.toObject())   
    }

    static get actions() 
    { 
        return foundry.utils.mergeObject(super.actions, {
          useMagic: this._onUseMagic,
          overcastClick : this.onOvercastClick,
          overcastReset : this.onOvercastReset,
          dispel: this.onDispel,
          executeAction: this.onExecuteAction,
          applyHealing: this.onApplyHealing,
          chooseCriticalCast: this.onChooseCriticalCast,
          applyCriticalDeflection : this.onApplyCriticalDeflection,
          expandItem: this._onExpandItem,
          rollTest: this._onRollTest
    }); 
    }

    get canEdit()
    {
      let msg = this.parent
      return msg.isOwner || msg.isAuthor;
    }

    async getHeaderToken()
    {
      let token = this.test.actor.getActiveTokens()[0]?.document || this.test.actor.prototypeToken;

      let path = token.hidden ? "systems/wfrp4e/tokens/unknown.png" : token.texture.src;

      if (foundry.helpers.media.VideoHelper.hasVideoExtension(path))
      {
        path = await game.video.createThumbnail(path, { width: 50, height: 50 });
      }

      return path;
      
    }

    async onRender(html)
    {
      let header = html.querySelector(".message-header");

      let div = document.createElement("div")
      div.classList.add("message-token");
      let image = document.createElement("img");
      image.src = await this.getHeaderToken();
      image.style.zIndex = 1;
      div.appendChild(image);
      let test = this.test;
      if (test.actor.isMounted && test.actor.mount)
      {
        div.classList.add("mounted");
        let mount = document.createElement("img");
        mount.src = test.actor.mount.getActiveTokens()[0]?.document?.texture.src
        mount.style.zIndex = 0;
        div.appendChild(mount);
    }
      header.insertBefore(div, header.firstChild);

      if (!this.canEdit && game.settings.get("wfrp4e", "hideTestData"))
      {
        html.querySelector(".comparison")?.remove();
      }

      warhammer.utility.replacePopoutTokens(html);
    }

    static _onUseMagic(ev, target)
    {
      MagicUseMessageModel5e.create({test: this.test});
    }


    static _onExpandItem(ev, target) {
      target.parentElement.querySelector(".item-description").classList.toggle("expanded");
    }

    
  static _onRollTest(ev, target) {
    let actors = selectedWithFallback();

    actors.forEach(a => {
      this.test.item.system.getTestModel().setup(a, this.test.item, {}, "target");
    })
  }

          // Respond to overcast button clicks
  static onOvercastClick(event, target) {
    event.preventDefault();
    if (!this.canEdit)
      return ui.notifications.error("CHAT.EditError", {localize: true})

    let test = this.test
    let overcastChoice = target.dataset.overcast;
    // Set overcast and rerender card
    test.overcast(overcastChoice)
  }

  // Button to reset the overcasts
  static onOvercastReset(event) {
    event.preventDefault();
    if (!this.canEdit)
      return ui.notifications.error("CHAT.EditError", {localize: true})

    let test = this.test
    test.resetOvercasts()
  }

  static async onDispel(ev, target)
  {
    let actor = selectedWithFallback()[0];

    if (!actor)
    {
      return ui.notifications.warn("No character assigned or Token selected")
    }


    try {
      let test = await actor.setupDispel(this.test)
      test.roll();

    }
    catch(e)
    {
      ui.notifications.error(e.message);
    }
  }

  static async onApplyHealing(ev, target) 
  {
    let test = this.test;

    if (test.context.healingApplied)
    {
      ui.notifications.warn(game.i18n.format("ErrorHealingAlreadyApplied", {actor: test.context.healingApplied.name}));
      return;
    }

    let actor = Array.from(game.user.targets)[0]?.actor || test.actor;

    if (test.context.flags.rest)
    {
      actor = test.actor;
    }

    let amount = parseInt(target.dataset.amount);

    if (!actor || !amount)
    {
      return;
    }

    if (!actor.isOwner)
    {
      ui.notifications.error(game.i18n.format("ErrorHealingPermission", {actor: actor.name}));
      return;
    }

    // Mark before awaiting so a quick second click can't heal twice
    test.context.healingApplied = {name: actor.name, uuid: actor.uuid, amount};

    await actor.modifyWounds(amount);
    ChatMessage.implementation.create({content: `<p>${game.i18n.format("RestRecoverHealed", {actor: actor.name, amount: amount} )}</p>`, flavor: test.context.flags.rest ? game.i18n.localize("RestRecover") : game.i18n.localize("Healing")});

    if (game.user.isGM || game.users.activeGM)
    {
      await test.renderRollCard();
    }
  }

  static async onExecuteAction(ev, target)
  {
    this.test.executeAction(target.dataset)
  }

  
  static async onChooseCriticalCast(ev, target)
  {
    if (!this.canEdit)
      return ui.notifications.error("CHAT.EditError", {localize: true})
    let test = this.test

    test.testData.criticalCastChoice = target.dataset.choice;
    test.roll();
  }

  static async onApplyCriticalDeflection(ev)
  {
      const targetTokens = game.user.targets.length > 0 ? game.user.targets.map(t => t.actor) : this.test.targets;
      const targetIntersection = targetTokens.filter(t => this.test.targets.includes(t));
      const hitLoc = this.test.result.hitloc.result;
      const type = ev.target.innerText;

      for (const target of targetIntersection) {
          if (target.isOwner) {
              let armour = target.physicalNonDamagedArmourAtLocation(hitLoc)
              if (armour.length)
              {
                  let chosen = await ItemDialog.create(armour, 1, {text : game.i18n.localize("DIALOG.ChooseArmour"), title : `${type} - ${target.name}`});
                  if (chosen[0])
                  {
                      chosen[0].system.damageItem(1, [hitLoc]);
                      ChatMessage.create({content: `<p>${game.i18n.format("CHAT.DamageToArmour",  {item: `@UUID[${chosen[0].uuid}]{${chosen[0].name}}`, type: type} )}</p>`, speaker : ChatMessage.getSpeaker({actor : target})})
                  }
              }
              else
              {
                  ui.notifications.error("ErrorNoArmourToDamage", {localize: true});
              }
          }
      }
  }


}