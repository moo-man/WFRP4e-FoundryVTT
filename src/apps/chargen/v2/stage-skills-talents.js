import WFRP_Utility from "../../../system/utility-wfrp4e";

export class SkillsTalentsStage extends BaseCharacterCreationStage
{
    static DEFAULT_OPTIONS = 
        {
            tag: "form",
            classes : ["species", "wfrp4e"],
            window : {
                title : "WH.CharacterCreation.Stage",
                contentClasses : ["standard-form"],
                frame: false,
                positioned: false
            },
            position : {
            },
            actions : {
              chooseTalents: this._onChooseTalents,
              rollTalents: this._onRollTalents,
              selectTalent: this._onSelectTalent,
              selectSpeciesTalent: this._onSelectSpeciesTalent,
              openRolledTalent: this._onOpenRolledTalent,
              rerollTalent: this._onRerollTalent,
              openTalent: this._onOpenTalent,
              openSkill: this._onOpenSkill
            },
            dragDrop: [{ dragSelector: ".skill-drag", dropSelector: ".drop-container" }]

        };

    static PARTS = {
        skillsTalents : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages/skills-talents.hbs", scrollable: [".skills", ".talents"]},
    };

    handleStageArgs({species, career})
    {
        this.data.species = new Item.implementation(species);
        this.data.career = new Item.implementation(career);

        this.data.speciesSkills = {
          none: this.data.species.system.skills.list,
          three: [],
          five: []
        }
        // Species and career skills, so both lists can mark Advanced skills
        this.data.advancedSkills = this._findAdvancedSkills([...new Set(this.data.species.system.skills.list.concat(this.data.career.system.skills))]);

        this.data.careerSkills = this.data.career.system.skills.reduce((obj, skill) => {
          obj[skill] = 0;
          return obj;
        }, {})

        this.data.careerAdvances = {
          total: 40,
          spent: 0
        }

        this.data.speciesTalents = {
          choices: [],
          random: [],
          randomUuids: []
        }

        this.data.talentLayout = this._buildTalentLayout();
        this.data.talentSelections = {};
        this.data.resolvedTalents = {};
        this.data.talentsResolved = false;
        this.data.talentImages = null;

        this.data.careerTalents = Promise.all(this.data.career.system.talents.map(i => game.wfrp4e.utility.findTalent(i)));
        // Index into careerTalents: specialised talents (e.g. Bless (Any)) are unsaved clones without a uuid
        this.data.selectedCareerTalent = null;

    }

    async getStageResults(formData) 
    {

        await super.getStageResults(formData);
        let skillAdvances = {};

        this.data.speciesSkills.three.forEach(s => {
          skillAdvances[s] = skillAdvances[s] ? skillAdvances[s] + 3 : 3
        })
        this.data.speciesSkills.five.forEach(s => {
          skillAdvances[s] = skillAdvances[s] ? skillAdvances[s] + 5 : 5
        })

        Object.keys(this.data.careerSkills).forEach(s => {
          skillAdvances[s] = skillAdvances[s] ? skillAdvances[s] + this.data.careerSkills[s] : this.data.careerSkills[s]
        })

        let result = {
          items: this.data.speciesTalents.choices.concat(this.data.speciesTalents.random).concat(this.data.careerTalents[this.data.selectedCareerTalent]?.toObject?.()).filter(i => i),
          skillAdvances,
        }

        return result;
    }

    async validateSubmit()
    {
        await super.validateSubmit();
        if (Object.values(this.data.careerSkills).some(adv => adv > 10))
        {
            throw this.error("SkillAdvanceAllocationLimit");
        }
        if (this.data.careerAdvances.left < 0)
        {
            throw this.error("SkillAdvanceOverAllocation");
        }

        if (this.data.selectedCareerTalent == null)
        {
            throw this.error("NoCareerTalent");
        }

        let speciesSkillCount = this.data.species.system.skills.list.length;
        let five = Math.min(3, speciesSkillCount);
        let three = Math.min(3, speciesSkillCount - five);
        if (this.data.speciesSkills.five.length < five || this.data.speciesSkills.three.length < three)
        {
            throw this.error("SpeciesSkillsNotAllocated");
        }
        if (this.data.careerAdvances.left > 0)
        {
            throw this.error("CareerAdvancesNotAllocated", {left: this.data.careerAdvances.left});
        }
        if (this.data.talentLayout)
        {
            if (this.data.talentLayout.groups.some(g => !this.data.talentSelections[g.id]))
            {
                throw this.error("SpeciesTalentsNotChosen");
            }
        }
        else if (this.data.species.system.talents.choices.options.length && !this.data.speciesTalents.choices.length)
        {
            throw this.error("SpeciesTalentsNotChosen");
        }
        if (this.data.species.system.talents.random > 0 && !this.data.speciesTalents.random.length)
        {
            throw this.error("SpeciesTalentsNotRolled");
        }
        if (this._findDuplicateTalents().length)
        {
            throw this.error("DuplicateTalents", {talents: this._findDuplicateTalents().join(", ")});
        }
    }

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        this._computeSkillAdvances()
        this.data.careerTalents = await this.data.careerTalents;
        this.data.advancedSkills = await this.data.advancedSkills;
        if (this.data.talentLayout && !this.data.talentsResolved)
        {
            await this._resolveSpeciesTalents();
        }
        if (this.data.talentLayout)
        {
          let images = await this._getTalentImages();
          context.fixedTalents = this.data.talentLayout.fixed.map(o => ({id: o.id, name: o.name, img: images[o.id]}));
          context.talentGroups = this.data.talentLayout.groups.map(g => ({
            id: g.id,
            options: g.options.map(n => ({
              id: n.id,
              label: n.options.map(o => o.name).join(" + "),
              img: images[n.options[0]?.id],
              checked: this.data.talentSelections[g.id] == n.id
            }))
          }));
        }
        context.duplicateTalents = this._findDuplicateTalents();
        return context;
    }

    /**
     * Split the species talent choices into fixed talents and OR groups (shown as radio rows).
     * Returns null if the structure is too complex to show inline; the Choose Talents dialog is used instead.
     */
    _buildTalentLayout()
    {
      let choices = this.data.species.system.talents.choices;
      let root = choices.structure;
      if (!choices.options.length || !root)
      {
        return null;
      }
      let optionsOf = (node) => {
        if (node.type == "option")
        {
          return [choices.options.find(o => o.id == node.id)].filter(o => o);
        }
        if (node.type == "and" && node.options.every(o => o.type == "option"))
        {
          return node.options.map(o => choices.options.find(x => x.id == o.id)).filter(o => o);
        }
        return null;
      };

      let nodes = (root.type == "and" || root.options.length <= 1) ? root.options : [root];
      let layout = {fixed: [], groups: []};
      for (let node of nodes)
      {
        if (node.type == "or")
        {
          let options = node.options.map(o => ({id: o.id, options: optionsOf(o)}));
          if (options.some(o => !o.options))
          {
            return null;
          }
          layout.groups.push({id: node.id, options});
        }
        else
        {
          let options = optionsOf(node);
          if (!options)
          {
            return null;
          }
          layout.fixed.push(...options);
        }
      }
      return layout;
    }

    async _resolveSpeciesTalents()
    {
      let choices = this.data.species.system.talents.choices;
      let options = [...this.data.talentLayout.fixed];
      for (let group of this.data.talentLayout.groups)
      {
        let selected = group.options.find(o => o.id == this.data.talentSelections[group.id]);
        if (selected)
        {
          options.push(...selected.options);
        }
      }

      let documents = [];
      for (let option of options)
      {
        this.data.resolvedTalents[option.id] ??= await choices.getOptionDocument(option.id, this.data.species);
        documents.push(this.data.resolvedTalents[option.id]);
      }
      documents = await choices.runScript(documents, this.data.species);
      this.data.speciesTalents.choices = documents.filter(d => d).map(d => d.toObject?.() || d);
      this.data.talentsResolved = true;
    }

    async _getTalentImages()
    {
      if (!this.data.talentImages)
      {
        let images = {};
        let layout = this.data.talentLayout;
        let options = layout.fixed.concat(layout.groups.flatMap(g => g.options.flatMap(n => n.options)));
        for (let option of options)
        {
          let document = ["id", "uuid"].includes(option.idType) ? await warhammer.utility.findItemId(option.documentId) : null;
          images[option.id] = document?.img || "icons/svg/item-bag.svg";
        }
        this.data.talentImages = images;
      }
      return this.data.talentImages;
    }

    async _openTalentOption(optionId)
    {
      let option = this.data.species.system.talents.choices.options.find(o => o.id == optionId);
      let document = option?.documentId ? await warhammer.utility.findItemId(option.documentId) : null;
      document?.sheet?.render(true);
    }

    /**
     * Find the stored item (talent or skill) for a name. Specialised names (e.g. Bless (Any), Language (Bretonnian))
     * may not exist as items, so look up the exact name first, then the first item with the same base name.
     */
    async _findItemByName(name, type = "talent")
    {
      if (!name)
      {
        return;
      }
      let utility = game.wfrp4e.utility;
      let exact = await utility.findExactName(name, type);
      if (exact)
      {
        return exact;
      }
      let baseName = utility.extractBaseName(name);
      let world = game.items.contents.find(i => i.type == type && utility.extractBaseName(i.name) == baseName);
      if (world)
      {
        return world;
      }
      for (let pack of game.wfrp4e.tags.getPacksWithTag(type))
      {
        let index = pack.indexed ? pack.index : await pack.getIndex();
        let entry = index.find(i => i.type == type && utility.extractBaseName(i.name) == baseName);
        if (entry)
        {
          return pack.getDocument(entry._id);
        }
      }
    }

    static async _onOpenSkill(ev, target)
    {
      (await this._findItemByName(target.dataset.name, "skill"))?.sheet?.render(true);
    }

    static async _onOpenTalent(ev, target)
    {
      await this._openTalentOption(target.dataset.option);
    }

    static async _onSelectSpeciesTalent(ev, target)
    {
      if (this.data.talentSelections[target.dataset.group] == target.dataset.node)
      {
        return;
      }
      this.data.talentSelections[target.dataset.group] = target.dataset.node;
      await this._resolveSpeciesTalents();
      this.render({force: true});
    }

    static async _onOpenRolledTalent(ev, target)
    {
      let uuid = this.data.speciesTalents.randomUuids[Number(target.dataset.index)];
      let document = uuid ? await fromUuid(uuid) : null;
      document?.sheet?.render(true);
    }

    async _computeSkillAdvances()
    {
      this.data.careerAdvances.spent = Object.values(this.data.careerSkills).reduce((a, b) => a + b, 0);
      this.data.careerAdvances.left = this.data.careerAdvances.total - this.data.careerAdvances.spent;
    }

    /**
     * Names of the given skills that are Advanced (marked with an icon in the species skill lists)
     */
    async _findAdvancedSkills(names)
    {
      let advanced = [];
      for (let name of names)
      {
        try 
        {
          let skill = await WFRP_Utility.findSkill(name);
          if (skill && !skill.system.isBasic)
          {
            advanced.push(name);
          }
        }
        catch(e)
        {
          // Skill not found: shown without the icon
        }
      }
      return advanced;
    }

    _findDuplicateTalents()
    {
      let existing = [];
      let duplicates = [];
      for(let talent of this.data.speciesTalents.choices.concat(this.data.speciesTalents.random))
      {
        if (existing.includes(talent.name))
        {
          duplicates.push(talent.name);
        }
        else 
        {
          existing.push(talent.name);
        }
      }
      return duplicates;
    }

    _onDragStart(ev)
    {
      ev.dataTransfer.setData("text/plain", JSON.stringify({type: "Skill", key: ev.target.dataset.skill, from: ev.target.closest(".drop-container").dataset.drop}));
    }

    async _onDropSkill(dropData, ev)
    {
      let skill = dropData.key;
      let target = ev.target.closest(".drop-container")?.dataset.drop;
      let from = dropData.from;

      if (!target || target == from)
      {
        return;
      }

      if (target != "none" && this.data.speciesSkills[target].length >= 3)
      {
        return ui.notifications.error(this.error("SpeciesSkills").message);
      }
      
      this.data.speciesSkills[from] = this.data.speciesSkills[from].filter(i => i != skill);      
      this.data.speciesSkills[target] = this.data.speciesSkills[target].concat(skill);
      this.render({force: true})
    }

    static async _onChooseTalents()
    {
      let talents = await this.data.species.system.talents.choices.promptDecision();
      if (talents.length)
      {
        this.data.speciesTalents.choices = talents.map(i => i.toObject?.() || i);
      }
      this.render({force: true})
    }

    static async _onRollTalents()
    {
      let rolled = [];
      this.data.speciesTalents.randomUuids = [];
      for(let i = 0; i < this.data.species.system.talents.random; i++)
      {
        rolled.push(await this._rollSpeciesTalent(i));
      }
      this.updateMessage("Rolled", { rolled: rolled.map(i => i.name).join(", ") })
      this.data.speciesTalents.random = rolled;
      this.render({force: true})
    }

    async _rollSpeciesTalent(index)
    {
      let table = await this.data.species.system.tables.talents.document;
      let result = await table.roll();
      this.data.speciesTalents.randomUuids[index] = result.results[0].documentUuid;
      return (await fromUuid(result.results[0].documentUuid)).toObject();
    }

    static async _onSelectTalent(ev, target)
    {
      if (this.data.selectedCareerTalent == Number(target.dataset.index))
      {
        return;
      }
      this.data.selectedCareerTalent = Number(target.dataset.index);
      this.render({force: true})
    }

    static async _onRerollTalent(ev, target)
    {
      // Rolled talents are plain objects (no uuid), so identify them by position
      let index = Number(target.closest("[data-index]").dataset.index);
      let talents = this.data.speciesTalents.random;
      if (talents[index])
      {
        talents[index] = await this._rollSpeciesTalent(index);
        this.updateMessage("RerolledDuplicateTalent", { rolled: talents[index].name })
      }
      this.render({force: true});
    }

    _addEventListeners()
    {
      // Species skill chips are dragged, so they open on double click
      this.element.querySelectorAll(".skill-drag").forEach(el => {
        el.addEventListener("dblclick", async () => {
          (await this._findItemByName(el.dataset.skill, "skill"))?.sheet?.render(true);
        })
      })

      this.element.querySelectorAll("[data-action=selectTalent]").forEach(el => {
        el.addEventListener("dblclick", async () => {
          let talent = this.data.careerTalents[Number(el.dataset.index)];
          (await this._findItemByName(talent?.name))?.sheet?.render(true);
        })
      })

      this.element.querySelectorAll("[data-action=selectSpeciesTalent]").forEach(el => {
        el.addEventListener("dblclick", () => {
          let node = this.data.talentLayout?.groups.find(g => g.id == el.dataset.group)?.options.find(n => n.id == el.dataset.node);
          node?.options.forEach(o => this._openTalentOption(o.id));
        })
      })

      this.element.querySelectorAll("[data-skill]").forEach(el => {
        el.addEventListener("focusin", (ev) => ev.target.select())
        el.addEventListener("change", (ev) => {
          let value = Math.max(0, Number(ev.target.value));
          this.data.careerSkills[ev.target.dataset.skill] = value;
          this.render({force: true});
        })
      })

    }

}