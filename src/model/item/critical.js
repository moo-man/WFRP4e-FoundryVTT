import { LocationalItemModel } from "./components/locational";
import TestDataModel from "./components/test";
let fields = foundry.data.fields;

export class CriticalModel extends LocationalItemModel {

    static LOCALIZATION_PREFIXES = ["WH.Models.critical"];

    static defineSchema() {
        let schema = super.defineSchema();
        schema.wounds = new fields.SchemaField({
            value: new fields.StringField(),
        });
        schema.amputation = new fields.StringField({initial: ""}),
        schema.modifier = new fields.SchemaField({
            value: new fields.StringField(),
        });

        schema.test = new fields.EmbeddedDataField(TestDataModel, {noSelf: true});

        return schema;
    }


    static get compendiumBrowserFilters() {
        return new Map([
            ...Array.from(super.compendiumBrowserFilters),
            ["wounds", {
                label: this.LOCALIZATION_PREFIXES + ".FIELDS.wounds.value.label",
                type: "range",
                config: {
                    keyPath: "system.wounds.value"
                }
            }]
        ]);
    }

    /**
     * Used to identify an Item as one being a child or instance of CriticalModel
     *
     * @final
     * @returns {boolean}
     */
    get isCrticial() 
    {
        return true;
    }

    async _onCreate(data, options, user) {
        await super._onCreate(data, options, user);
        if (this.parent.actor && this.parent.actor.type != "vehicle" && game.user.id == user) 
        {
            let actor = this.parent.actor;
            try {

                let newWounds;
                let appliedWounds = Number.parseInt(this.wounds.value);
                if (Number.isInteger(appliedWounds)) 
                {
                    ui.notifications.notify(`${this.wounds.value} ${game.i18n.localize("CHAT.CriticalWoundsApplied")} ${actor.name}`)
                    newWounds = actor.status.wounds.value - appliedWounds;
                } 
                else if (this.wounds.value.toLowerCase() == "death") 
                {
                    newWounds = 0;
                }

                if (game.combat && game.user.isGM) {
                    let minorInfections = game.combat.getFlag("wfrp4e", "minorInfections") || []
                    minorInfections.push(actor.name)
                    game.combat.setFlag("wfrp4e", "minorInfections", null).then(c => game.combat.setFlag("wfrp4e", "minorInfections", minorInfections))
                }
                if (!isNaN(newWounds))
                {
                    await actor.update({ "system.status.wounds.value": newWounds });
                }

                await this.amputationTest();
            }
            catch (e) {
                console.error(`_onCreate from ${this.parent?.actor?.name} threw error: ${e}.\n Arguments:`, this);
            }
        }
    }

    async amputationTest(actor)
    {
        actor = actor || this.parent.actor;
        if (!this.amputation || !actor)
        {
            return;
        }

        let test = await actor.setupSkill("Endurance", {fields: {difficulty: this.amputation}, skipTargets: true, appendTitle: ` - Amputation`});
        await test.roll();
        if (test.failed)
        {
            await actor.addCondition("prone");
            if (test.result.SL <= -4)
            {
                await actor.addCondition("unconscious");
            }
            else if (test.result.SL <= -1)
            {
                await actor.addCondition("stunned");
            }

        }
    }

    async expandData(htmlOptions) {
        let data = await super.expandData(htmlOptions);
        data.properties.push(`<b>${game.i18n.localize("Wounds")}</b>: ${this.wounds.value}`)
        if (this.modifier.value)
          data.properties.push(`<b>${game.i18n.localize("Modifier")}</b>: ${this.modifier.value}`)
        return data;
      }

      chatData() {
        let properties = [];
        properties.push(`<b>${game.i18n.localize("Wounds")}</b>: ${this.wounds.value}`);
        properties.push(`<b>${game.i18n.localize("Location")}</b>: ${this.location.value}`);
        if (this.modifier.value)
          properties.push(`<b>${game.i18n.localize("Modifier")}</b>: ${this.modifier.value}`);
        return properties;
      }

}