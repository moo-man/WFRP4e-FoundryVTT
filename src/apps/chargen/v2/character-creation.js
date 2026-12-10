import { AttributesStage } from "./stage-attributes";
import { CareerStage } from "./stage-career";
import { DetailsStage } from "./stage-details";
import { SkillsTalentsStage } from "./stage-skills-talents";
import { SpeciesStage } from "./stage-species";
import { TrappingsStage } from "./stage-trappings";
import WFRP_Utility from "../../../system/utility-wfrp4e";

export class WFRP4eCharacterCreation extends StagedCharacterCreation
{

    static DEFAULT_OPTIONS = 
        {
            tag: "form",
            classes : ["wfrp4e"],
            position : {

            },
        };
    
    static PARTS = {
        stages : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages.hbs"},
        active : {template : "systems/wfrp4e/templates/apps/chargen/v2/active.hbs", classes:["active-stage"]},
        footer : {
            template : "templates/generic/form-footer.hbs"
        }
    };

    _setupStages()
    {
        this.addStage("species", SpeciesStage, {dependsOn: [], title: "Species"});
        this.addStage("career", CareerStage, {dependsOn: ["species"], title: "Career"});
        this.addStage("attributes", AttributesStage, {dependsOn: ["career"], title: "Attributes"});
        this.addStage("skills-talents", SkillsTalentsStage, {dependsOn: ["career", "species"], title: "Skills & Talents"});
        this.addStage("trappings", TrappingsStage, {dependsOn: ["career"], title: "Trappings"});
        this.addStage("details", DetailsStage, {dependsOn: ["species"], title: "Details"});
    }

    _prepareStagesContext(context)
    {
        // In stage order, so stages added by modules (with an order) show in the right place
        context.stages = Object.fromEntries(this.stageOrder.filter(id => this.stages[id]).map(id => [id, this.stages[id]]));
        context.stageContext = this.stageContext;
        return context;
    }

    getArgsForStage(stageId)
    {
        if (stageId == "career")
        {
            return this.stageResults.species.items[0];
        }
        if (stageId == "attributes")
        {
            return {species: this.stageResults.species.items[0], career: this.stageResults.career.items[0]}
        }

        if (stageId == "skills-talents")
        {
            return {species: this.stageResults.species.items[0], career: this.stageResults.career.items[0]}
        }

        if (stageId == "trappings")
        {
            return {species: this.stageResults.species.items[0], career: this.stageResults.career.items[0]}
        }

        if (stageId == "details")
        {
            return {species: this.stageResults.species.items[0]}
        }

        // Stages added by modules
        return {species: this.stageResults.species?.items[0], career: this.stageResults.career?.items[0]}
    }

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        let label = (!this._activeStage && this.nextStage) ? "Next Stage" : "Submit Stage";
        context.buttons = [{ type: "submit", label }];

        return context;
    }

    async getCharacterHTML()
    {
        let character = this.compileCharacter();
        let data = this.compileResults();

        let talents = character.itemTypes.talent.map(i =>
        {
            let uuid = i._stats?.compendiumSource || i.flags?.core?.sourceId;
            return uuid ? `@UUID[${uuid}]{${i.name}}` : i.name;
        }).join(", ");

        let templateData = {
            character, 
            species: this.stageResults.species?.items[0], 
            career: this.stageResults.career?.items[0],
            skills: (await this._skillsDisplay(character, data.skillAdvances || {})).join(", "),
            talents: await foundry.applications.ux.TextEditor.implementation.enrichHTML(talents),
            trappings: character.itemTags.physical?.map(i => i.system.quantity?.value > 1 ? `${i.name} (${i.system.quantity.value})` : i.name).join(", ")
        }

        let html = await foundry.applications.handlebars.renderTemplate("systems/wfrp4e/templates/apps/chargen/v2/character-data.hbs", templateData);
        let el = document.createElement("div");
        el.innerHTML = html;
        return el;
    }


    // "Perception +8 (63)": advances and the test value from the skill's characteristic
    async _skillsDisplay(character, skillAdvances)
    {
        this._skillCache ??= {};
        let skills = [];
        for (let [name, advances] of Object.entries(skillAdvances))
        {
            if (!advances)
            {
                continue;
            }
            this._skillCache[name] ??= WFRP_Utility.findSkill(name).catch(() => null);
            let characteristic = (await this._skillCache[name])?.system.characteristic.value;
            let base = character.system.characteristics[characteristic]?.value;
            skills.push(base != undefined ? `${name} +${advances} (${base + advances})` : `${name} +${advances}`);
        }
        return skills;
    }

    getSystemData()
    {
        return {
            type : "character"
        }
    }

    async createCharacter()
    {
        let data = foundry.utils.mergeObject(this.compileResults(), this.getSystemData());
        let skillAdvances = data.skillAdvances || {};
        delete data.skillAdvances;

        let items = data.items.filter(i => i).map(i => i instanceof foundry.abstract.Document ? i.toObject() : foundry.utils.deepClone(i));
        delete data.items;

        // The chosen career is the current one
        let career = items.find(i => i.type == "career");
        if (career)
        {
            foundry.utils.setProperty(career, "system.current.value", true);
        }

        // Species and subspecies names for the character details
        let species = this.stageResults.species?.items[0];
        if (species)
        {
            let parentName = species.system?.subspeciesOf?.name;
            foundry.utils.setProperty(data, "system.details.species.value", parentName || species.name);
            if (parentName)
            {
                foundry.utils.setProperty(data, "system.details.species.subspecies", species.name);
            }
        }

        // Fortune and Resolve start equal to Fate and Resilience
        foundry.utils.setProperty(data, "system.status.fortune.value", foundry.utils.getProperty(data, "system.status.fate.value") || 0);
        foundry.utils.setProperty(data, "system.status.resolve.value", foundry.utils.getProperty(data, "system.status.resilience.value") || 0);

        // Every coin type, empty unless income gave some
        let money = await WFRP_Utility.allMoneyItems();
        money.forEach(m => m.system.quantity.value = 0);
        items = items.concat(money.filter(m => !items.find(i => i.type == "money" && i.name == m.name)));

        items = items.concat(await this._compileSkills(skillAdvances));

        // Items are created separately so their creation scripts run
        let actor;
        if (game.user.isGM || game.user.can("ACTOR_CREATE"))
        {
            actor = await Actor.implementation.create(data, {skipItems : true});
        }
        else
        {
            data._id = foundry.utils.randomID();
            await warhammer.apps.SocketHandlers.call("createActor", {id : game.user.id, data, options : {skipSpecialisationChoice : true, skipItems : true, keepId : true}}, "GM");
            actor = game.actors.get(data._id);
        }

        if (!actor)
        {
            throw new Error("Could not create the Actor");
        }
        await actor.createEmbeddedDocuments("Item", items, {skipSpecialisationChoice : true});
        return actor;
    }

    /**
     * Basic skills plus every advanced skill, with the advances from the Skills & Talents stage (as the v1 flow)
     */
    async _compileSkills(skillAdvances)
    {
        let skills = await WFRP_Utility.allBasicSkills();
        for (let [name, advances] of Object.entries(skillAdvances))
        {
            if (!Number.isNumeric(advances))
            {
                continue;
            }
            let skill = skills.find(s => s.name == name);
            if (!skill)
            {
                try
                {
                    skill = (await WFRP_Utility.findSkill(name))?.toObject();
                }
                catch(e)
                {
                    console.warn(e);
                }
                if (!skill)
                {
                    ui.notifications.warn(`Skill ${name} not found`);
                    continue;
                }
                skills.push(skill);
            }
            skill.system.advances.value += Number(advances);
        }

        return skills.filter(s =>
        {
            if (s.system.advances.value > 0)
            {
                return true;
            }
            // Basic, non-specialised skills (e.g. Cool), and basic grouped skills without a specialisation (e.g. Art)
            if (s.system.advanced.value == "bsc" && s.system.grouped.value == "noSpec")
            {
                return true;
            }
            return s.system.advanced.value == "bsc" && s.system.grouped.value == "isSpec" && !s.name.includes("(");
        });
    }
}






