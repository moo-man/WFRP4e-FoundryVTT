import ChannelTest from "../../system/rolls/channel-test";
import SkillDialog from "./skill-dialog";

export default class ChannellingDialog extends SkillDialog {

    chatTemplate = "systems/wfrp4e/templates/chat/roll/channel-card.hbs"
    testClass = ChannelTest



    get item()
    {
      return this.data.spell
    }

    get spell() 
    {
      return this.item;
    }

    static PARTS = {
        fields : {
            template : "systems/wfrp4e/templates/dialog/type/base-dialog.hbs",
            fields: true
        },
        modifiers : {
            template : "modules/warhammer-lib/templates/partials/dialog-modifiers.hbs",
            modifiers: true
        },
        specific : {
            template : "systems/wfrp4e/templates/dialog/type/channel-dialog.hbs",
        },
        footer : {
            template : "templates/generic/form-footer.hbs"
        }
    };

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        context.ingredientModes = {
            none : "IngredientNone",
            power : "IngredientPower",
            control : "IngredientControl"
        }
        return context;
    }

    static async setupData(spell, actor, context={}, options={})
    {

        let skill;
        if (spell.system.wind && spell.system.wind.value) 
        {
            skill = actor.itemTags["skill"].find(i => i.name.toLowerCase() == spell.system.wind.value.toLowerCase());
        }
        else if (game.wfrp4e.config.magicWind[spell.system.lore.value[0]] == "None")
        {
            skill = actor.itemTags["skill"].find(x => x.name.toLowerCase().includes(game.i18n.localize("NAME.Channelling").toLowerCase()))
        }
        else 
        {
            if (spell.system.lore.value.length > 1)
            {
                let channellingSkills = spell.system.lore.value.map(lore => actor.itemTags["skill"].find(x => x.name.includes(game.wfrp4e.config.magicWind[lore])));

                if (channellingSkills.some(i => !i))
                {
                    ui.notifications.notify("Multi-Lore Spell: Lowest channelling skill not found, using Willpower")
                }
                else 
                {
                    skill = channellingSkills.sort((a, b) => a.system.total.value - b.system.total.value)[0];
                    ui.notifications.notify(`Multi-Lore Spell: Using lowest Channelling Skill (${skill.specifier})`)
                }
            }
            else 
            {
                skill = actor.itemTags["skill"].find(x => x.name.includes(game.wfrp4e.config.magicWind[spell.system.lore.value[0]]));
            }
        }

        if (!skill)
        {
            skill = {
                name : `${game.i18n.localize("NAME.Channelling")} (${game.wfrp4e.config.magicWind[spell.system.lore.value]})`,
                id : "unknown",
                system : {
                    characteristic : {
                        value : "wp"
                    }
                }
            }
        }
                
        context.title = context.title || game.i18n.localize("ChannellingTest") + " - " + spell.name;
        context.title += context.appendTitle || "";
        delete context.appendTitle;

        let dialogData = await super.setupData(skill, actor, context, options);
        let data = dialogData.data;
        data.spell = spell;
        data.scripts = data.scripts.concat(spell.getScripts("dialog").filter(s => !s.options.defending))

        return dialogData;
    }

    computeFields() {
        super.computeFields();
        let talentMetal = this.actor.has("Arcane Magic (Metal)", "talent");
        let talentBeasts = this.actor.has("Arcane Magic (Beasts)", "talent");
        let wearingArmour = {
            head: 0,
            lArm: 0,
            rArm: 0,
            lLeg: 0,
            rLeg: 0,
            body: 0,
        };
        let debuff = 0;
        for (let a of this.actor.itemTags["armour"].filter(i => i.isEquipped)) {
            if ((a.system.isMetal && !talentMetal) || (a.system.isLeather && !talentBeasts)) {
                const currentAP = a.system.currentAP;
                for (let loc in currentAP) {
                    wearingArmour[loc] = currentAP[loc] + wearingArmour[loc];
                }
            }
        }
        for (let loc in wearingArmour) {
            debuff = Math.max(debuff, wearingArmour[loc]);
        }

        if (debuff > 0) {
            this.fields.slBonus += -debuff;
            this.tooltips.add("slBonus", -debuff, game.i18n.localize("SHEET.SpellcasterArmourPenalties"));
        }
    }

    _getSubmissionData()
    {
        let data = super._getSubmissionData();
        data.item = this.data.spell.id
        return data;
    }

    _computeAdvantage()
    {
        // @HOUSE
        if (game.settings.get("wfrp4e", "homebrew").mooMagicAdvantage)
        {
            return super._computeAdvantage();
        }
        else 
        {
            return 0;
        }
    }

    // Backwards compatibility for effects
    get type() 
    {
        return "channelling";
    }
}