import Advancement from "../../system/advancement";
import WFRP_Audio from "../../system/audio-wfrp4e";
import ActiveEffectWFRP4e from "../../system/effect-wfrp4e";
import WFRP_Utility from "../../system/utility-wfrp4e";
import { OvercastItemModel } from "./components/overcast";
import TestDataModel from "./components/test";
let fields = foundry.data.fields;

export class SpellModel extends OvercastItemModel {
    static LOCALIZATION_PREFIXES = ["WH.Models.spell"];

    static defineSchema() {
        let schema = super.defineSchema();

        schema.lore = new fields.SchemaField({
            value: new fields.ArrayField(new fields.StringField()),
            effectString: new fields.StringField(),
            chosen: new fields.StringField()
        });
        schema.range = new fields.SchemaField({
            value: new fields.StringField(),
            vortex: new fields.BooleanField(),
            maximum: new fields.BooleanField()
        });
        schema.target = new fields.SchemaField({
            value: new fields.StringField(),
            aoe: new fields.BooleanField(),
            maximum: new fields.BooleanField()
        });
        schema.duration = new fields.SchemaField({
            value: new fields.StringField(),
            extendable: new fields.BooleanField(),
            maximum: new fields.BooleanField()
        });
        schema.damage = new fields.SchemaField({
            dice: new fields.StringField(),
            value: new fields.StringField(),
        });
        schema.cn = new fields.SchemaField({
            value: new fields.NumberField(),
            SL: new fields.NumberField(),
        });
        schema.magicMissile = new fields.SchemaField({
            value: new fields.BooleanField(),
        });
        schema.ritual = new fields.SchemaField({
            value: new fields.BooleanField(),
            type: new fields.StringField(),
            xp: new fields.NumberField(),
        });
        schema.memorized = new fields.SchemaField({
            value: new fields.BooleanField(),
        });
        schema.skill = new fields.SchemaField({
            value: new fields.StringField(),
        });
        schema.ingredients = new fields.ArrayField(new fields.StringField());
        schema.currentIng = new fields.SchemaField({
            value: new fields.StringField(),
        });
        schema.wind = new fields.SchemaField({
            value: new fields.StringField(),
        });
        schema.test = new fields.EmbeddedDataField(TestDataModel, {noSelf: true});

        return schema;
    }

    static get compendiumBrowserFilters() {
      return new Map([
        ...Array.from(super.compendiumBrowserFilters),
        ["lore", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.lore.value.label",
          type: "set",
          config: {
            blank: "None",
            choices : game.wfrp4e.config.magicLores,
            keyPath: "system.lore.value"
          }
        }],
        ["range", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.range.value.label",
          type: "text",
          config: {
            keyPath: "system.range.value"
          }
        }],
        ["target", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.target.value.label",
          type: "text",
          config: {
            keyPath: "system.target.value"
          }
        }],
        ["aoe", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.target.aoe.label",
          type: "boolean",
          config: {
            keyPath: "system.target.aoe"
          }
        }],
        ["duration", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.duration.value.label",
          type: "text",
          config: {
            keyPath: "system.duration.value"
          }
        }],
        ["magicMissile", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.magicMissile.value.label",
          type: "boolean",
          config: {
            keyPath: "system.magicMissile.value",
          }
        }],
        ["ritual", {
          label: this.LOCALIZATION_PREFIXES + ".FIELDS.ritual.value.label",
          type: "boolean",
          config: {
            keyPath: "system.ritual.value",
          }
        }],
        ["doesDamage", {
          label: "SHEET.DoesDamage",
          type: "boolean",
          config: {
            keyPath: "system.damage",
            valueGetter: (data) => !!data.system.damage?.value?.length || !!data.system.damage?.dice?.length,
          }
        }],
      ]);
    }

    async _preUpdate(data, options, user)
    {
      await super._preUpdate(data, options, user)
      if (foundry.utils.hasProperty(options.changed, "system.cn.SL"))
      {
          data.system.cn.SL = Math.max(data.system.cn.SL, 0);
      }

      if (foundry.utils.hasProperty(options, "changed.system.cn.SL") && game.settings.get("wfrp4e", "useWoMChannelling") && !options.updateWoM)
      {
        let items = this.parent.actor?.items.filter(s => s.type == "spell" && s.system.lore.value[0] == this.lore.value[0] && s.id != this.parent.id).map(s => {
          return {
            _id : s.id,
            "system.cn.SL" : options.changed.system.cn.SL
          }
        })
        this.parent.actor?.updateEmbeddedDocuments("Item", items, {updateWoM : true});
      }
    }

    async _onUpdate(data, options, user)
    {
      if (game.user.id == user && this.parent.actor?.type == "character" && foundry.utils.hasProperty(options.changed, "system.memorized.value"))
      {
        if (options.changed.system.memorized.value)
        {
          WFRP_Audio.PlayContextAudio({ item: this.parent, action: "memorize" })
          await Advancement.memorizeCostDialog(this.parent, this.parent.actor)
        }
        else 
        {
          WFRP_Audio.PlayContextAudio({ item: this.parent, action: "unmemorize" })
        }
      }
    }

    /**
     * Used to identify an Item as one being a child or instance of SpellModel
     *
     * @final
     * @returns {boolean}
     */
    get isSpell() {
      return true;
    }

    get primaryLore()
    {
      return this.lore.value[0];
    }

    get ingredient() {
        if (this.currentIng.value)
          return this.parent.actor?.items.get(this.currentIng.value)
      }


      get ingredientList() {
        return this.parent.actor?.itemTags["trapping"].filter(t => t.trappingType.value == "ingredient" && t.spellIngredient.value == this.parent.id).map(i => {
          return {
            name: i.name + ` (${i.system.quantity.value})`,
            id: i.id
          }
        })
      }

      get Target() {
        return this.computeSpellPrayerFormula("target", {aoe: this.target.aoe})
      }

      get Duration() {
        let duration = this.computeSpellPrayerFormula("duration")
        if (this.duration?.extendable)
          duration += "+"
        return duration
      }

      get Range() {
          return this.computeSpellPrayerFormula("range")
      }

      get Damage() {
        return parseInt(this.computeSpellDamage(this.damage.value, {isMagicMissile: this.magicMissile.value}) || 0)
      }    
    
    

    async _preCreate(data, options, user) {
        await super._preCreate(data, options, user);

        if (this.parent.isOwned) {
            let actor = this.parent.actor;
            if (actor.type != "character" && actor.type != "vehicle") {
                this.updateSource({"memorized.value" : true});
            }

            if (actor.type == "character" && (this.lore.value == "petty" || this.lore.value == game.i18n.localize("WFRP4E.MagicLores.petty"))) {
                Advancement.memorizeCostDialog(this.parent, actor)
            }
        }
    }

    computeBase() {

      this.lore.effects = {};
      for(let lore of this.lore.value)
      {
        let effect = foundry.utils.deepClone(game.wfrp4e.config.loreEffects[lore])
        if (effect) 
        {
          foundry.utils.setProperty(effect, "flags.wfrp4e.lore", lore);
          foundry.utils.setProperty(effect, "flags.wfrp4e.path", "system.lore.effects." + lore);
          this.lore.effects[lore] = new ActiveEffectWFRP4e(effect, { parent: this.parent });
        }
      }
      this._addSpellDescription();
    }

    computeOwned()
    {
        this.cn.value = this.memorized.value ? this.cn.value : this.cn.value * 2;
        if (this.ritual?.value && !this.memorized.value)
        {
          this.cn.value *= 2; // Unmemorized rituals are 4 * CN
        }
        else 
        {
          this.overcast.usage = this.computeOvercastingData(this.parent.parent);
        }
    }

    usesWind(wind)
    {
      return this.lore.value.map(i => {
        if (game.wfrp4e.config.loreWind[i])
        {
          return game.wfrp4e.config.loreWind[i];
        }
        else // If no wind associated with lore, jsut match lore
        {
          return i;
        }
        
      }).includes(wind);
    }
    
    hasLore(lore)
    {
      if (!(lore instanceof Array))
      {
        lore = [lore];
      }
      return this.lore.value.some(l => lore.includes(l));
    }

    getSkillToUse(actor) 
    {
        actor = actor || this.parent.actor;
        let skills = actor?.itemTags["skill"] || []
        let skill
        // Use skill override, if not found, use Language (Magick)
        if (this.skill.value)
        {
            skill = skills.find(i => i.name.toLowerCase() == this.skill.value.toLowerCase())
        }
        if (!skill)
        {
            skill = skills.find(i => i.name.toLowerCase() == `${game.i18n.localize("NAME.Language")} (${game.i18n.localize("SPEC.Magick")})`.toLowerCase())
        }
        return skill
    }

    getOtherEffects()
    {
      if (this.lore.value.length > 1)
      {
        return super.getOtherEffects().concat(this.lore.effects?.[this.lore.chosen || this.primaryLore] || [])
      }
      else 
      {
        return super.getOtherEffects().concat(Object.values(this.lore.effects || {}) || [])
      }
    }

    /**
    * Augments the spell item's description with the lore effect
    * 
    * The spell's lore is added at the end of the spell's description for
    * an easy reminder. However, this causes issues because we don't want
    * the lore to be 'saved' in the description. So we append the lore
    * if it does not already exist
    * 
    * @param {Object} spell 'spell' type item
    */
    _addSpellDescription() {
        let description = this.description.value;
        if (description && description.includes(game.i18n.localize("SPELL.Lore")))
            return description

        // Use lore override if it exists
        if (this.lore.effectString)
            description += `<p>\n\n <b>${game.i18n.localize("SPELL.Lore")}</b> ${this.lore.effectString}<p>`;
        // Otherwise, use config value for lore effect
        else if (game.wfrp4e.config.loreEffectDescriptions && game.wfrp4e.config.loreEffectDescriptions[this.lore.value])
            description += `<p>\n\n <b>${game.i18n.localize("SPELL.Lore")}</b> ${game.wfrp4e.config.loreEffectDescriptions[this.lore.value]}<p>`;

        this.description.value = description
    }


    async expandData(htmlOptions) {
        let data = await super.expandData(htmlOptions);
        data.properties.push(`${game.i18n.localize("Range")}: ${this.Range}`);
        let target = this.Target;
        if (target?.toString()?.includes("AoE"))
          target = `<a class='aoe-template' data-id="${this.id}" data-actor-id="${this.parent.actor.id}"><i class="fas fa-ruler-combined"></i>${target}</a>`
        data.properties.push(`${game.i18n.localize("Target")}: ${target}`);
        data.properties.push(`${game.i18n.localize("Duration")}: ${this.Duration}`);
        if (this.magicMissile.value)
          data.properties.push(`${game.i18n.localize("Magic Missile")}: +${this.Damage}`);
        else if (this.damage.value || this.damage.dices) {
          let damage = this.Damage || "";
          if (this.damage.dice)
            damage += " + " + this.damage.dice
          data.properties.push(`${game.i18n.localize("Damage")}: ${damage}`);
        }
        return data;
      }

      chatData() {
        let properties = [];
        if (game.wfrp4e.config.magicLores[this.lore.value])
          properties.push(`<b>${game.i18n.localize("Lore")}</b>: ${game.wfrp4e.config.magicLores[this.lore.value]}`);
        else
          properties.push(`<b>${game.i18n.localize("Lore")}</b>: ${this.lore.value}`);
        properties.push(`<b>${game.i18n.localize("CN")}</b>: ${this.cn.value}`);
        properties.push(`<b>${game.i18n.localize("Range")}</b>: ${this.range.value}`);
        properties.push(`<b>${game.i18n.localize("Target")}</b>: ${this.target.value}`);
        properties.push(`<b>${game.i18n.localize("Duration")}</b>: ${this.duration.value}`);
        if (this.damage.value)
          properties.push(`<b>${game.i18n.localize("Damage")}</b>: ${this.damage.value}`);
    
        return properties;
      }


    /** @inheritdoc */
    static migrateData(data) 
    {
      super.migrateData(data);
      if (typeof data.lore.value == "string")
      {
        data.lore.value = [data.lore.value];
      }
      return data;
    }

    async toEmbed(config, options={})
    {
        let content = `<h4 ${config.noToc ? "data-no-toc='true'" : ""}>@UUID[${this.parent.uuid}]{${this.parent.name}}</h4>`
        let target = this.target.value;
        if (this.target.aoe)
        {
          target = `AoE (${target})`;
        }
        content += `<div style="display:flex; margin: 0px;">
                      <div style="width: 10rem; margin: 0px;"><strong>CN:</strong> ${this.cn.value}</div>
                      <div style="margin: 0px;"><strong>Range:</strong> ${this.range.value}</div>
                    </div>`;
        content += `<div style="display:flex; margin: 0px;">
                      <div style="width: 10rem; margin: 0px;"><strong>Target:</strong> ${target}</div>
                      <div style="margin: 0px;"><strong>Duration:</strong> ${this.duration.value}</div>
                    </div>`;
        content += this._source.description.value; // Don't want to include the added lore text
        
        let div = document.createElement("div");
        div.style = config.style;
        div.innerHTML = await foundry.applications.ux.TextEditor.implementation.enrichHTML(content, {relativeTo : this.parent, async: true, secrets : options.secrets});
        return div;
    }  

}