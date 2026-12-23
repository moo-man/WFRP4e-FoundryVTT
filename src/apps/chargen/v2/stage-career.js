export class CareerStage extends BaseCharacterCreationStage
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
                rollCareer: this._onRollCareer,
                chooseCareer: this._onChooseCareer,
                selectCareer: this._onSelectCareer
            },
            dragDrop: [{ dropSelector: "" }]
        };

    static PARTS = {
        career : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages/career.hbs", scrollable: [".table-content", ".careers-rolled"]},
        result : {
          template : "systems/wfrp4e/templates/apps/chargen/v2/stage-result.hbs"
        }
    };

    handleStageArgs(species)
    {
        this.data.species = new Item.implementation(species);
        this.data.table = this.data.species.system.tables.career.document;
        this.data.careers = warhammer.utility.findAllItems("career", "Loading Careers", true, ["id", "system.careergroup.value", "system.level.value"]);
        this.data.step = 0;
        this.data.careerChoices = [];
        this.data.selected = null;
        this.data.replacements = [];
        this.data.manuallyAdded = [];
        this.data.xp = null;
        this.data.manuallyChosen = null;
    }

    async _preResultSubmission()
    {
      let career = await warhammer.utility.findItemId(this.data.selected);
      this.updateMessage("Chose", {chosen : career.name})
    }

    async validateSubmit()
    {
        await super.validateSubmit();
        if (!this.data.selected)
        {
            throw this.error("NoCareer")
        }
    }

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        context.table = await this.data.table;
        context.tableResults = context.table?.results.map(r => ({id : r.id, img : r.img, range : r.range, name : this._getCareerName(r)}));
        context.step = this.data.step;
        context.careerChoices = this.data.careerChoices;
        context.replacements = this.data.replacements.filter(r => !this.data.careerChoices.some(c => c._id == r._id));
        context.selectedCareer = await warhammer.utility.findItemId(this.data.selected ?? "");
        context.manuallyChosen = this.data.manuallyChosen;
        return context;
    }

    async _preparePartContext(partId, context, options) {
      await super._preparePartContext(partId, context, options);
      if (partId == "result")
      {
        context.label = "Career";
        context.result = context.selectedCareer?.name;
        context.xp = this._computeXP();
      }
      return context;
    }

    async _onFirstRender(context, options)
    {
        await super._onFirstRender(context, options);
        this.element.addEventListener("dblclick", ev => 
        {
            let target = ev.target.closest("[data-action=chooseCareer], [data-action=selectCareer]");
            if (target)
            {
                this._openCareerSheet(target);
            }
        });
    }

    async _openCareerSheet(target)
    {
        let career;
        if (target.dataset.action == "chooseCareer")
        {
            let result = (await this.data.table).results.get(target.dataset.id);
            career = (await this.findT1Careers(this._getCareerName(result)))[0];
        }
        else 
        {
            career = {_id : target.dataset.id};
        }
        let document = career && await warhammer.utility.findItemId(career._id);
        if (!document)
        {
            return;
        }

        // Open the journal page the career description links to
        let pageUuid = document.system.description?.value?.match(/@UUID\[([^\]]*JournalEntryPage[^\]]*)\]/)?.[1];
        let page = pageUuid && await fromUuid(pageUuid);
        if (page)
        {
            await page.parent.sheet.render({force: true, pageId: page.id});
        }
        else
        {
            document.sheet.render(true);
        }
    }

    async _onRender(options)
    {
        await super._onRender(options)
        let selectedCareer = await warhammer.utility.findItemId(this.data.selected ?? "");
        if (selectedCareer)
        {
            let careersInGroup = (await this.data.careers).filter(c => c.system.careergroup.value == selectedCareer.system.careergroup.value);
            let careerHTML = await selectedCareer.system.toEmbed({tiers: careersInGroup.filter(i => i._id != selectedCareer.id).map(i => i.uuid).join(",")});
            let div = document.createElement("div");
            div.classList.add("wfrp4e-embed", "career");
            div.appendChild(careerHTML);
            this.element.querySelector(".career-details").appendChild(div);
        }
    }

    
    async getStageResults(formData) 
    {
        await super.getStageResults(formData);
        return {
            items: [await warhammer.utility.findItemId(this.data.selected)].map(i => i.toObject()),
            "system.details.experience.total" : this._computeXP()
        }
    }

    /**
     * @param {Number} number How many careers to roll
     * @param {Object} [options]
     * @param {Boolean} [options.unique] Reroll any career already among the choices
     */
    async addCareerChoice(number = 1, {unique = false} = {}) {

        for (let i = 0; i < number; i++)
        {
          let careerName = await this.rollCareerName();
          if (unique)
          {
            let attempts = 0;
            while (this.data.careerChoices.some(c => this._isSameCareer(c.system.careergroup.value, careerName)) && attempts++ < 100)
            {
              careerName = await this.rollCareerName();
            }
          }

          // Some books that add careers define replacement options, such as (If you roll career X you can use this new career Y (e.g. Soldier to Ironbreaker))
          // If there's a replacement option for a given career, add that replacement career too
          let replacements = await this.findReplacements(careerName);
    
          let t1Careers = await this.findT1Careers(careerName)
          
          this.data.careerChoices = this.data.careerChoices.concat(t1Careers);
          this.data.replacements = this.data.replacements.concat(replacements.filter(r => !this.data.replacements.some(i => i._id == r._id)));
    
          this.updateMessage("Rolled", {rolled : t1Careers.map(i => i.name).join(", ")})
        }
        this.render({force: true});
      }


  /**
   * Rolls on a career table based on provided species
   * Separated into its own function to cleanly overwrite in modules
   * 
   * @param {String} species Species table to roll on
   * @returns 
   */
  async rollCareerTable()
  {
    return (await this.data.table).roll();
  }

  async rollCareerName()
  {
    return this._getCareerName((await this.rollCareerTable()).results[0]);
  }

  // Some career tables only have the career's name as a link in the description
  _getCareerName(result)
  {
    return result?.name || game.wfrp4e.utility.extractLinkLabel(result?.description);
  }

  // Books don't always agree on case, spaces and punctuation (e.g. Ironbreaker and Iron Breaker, or curly apostrophes)
  _isSameCareer(a, b)
  {
    let simplify = (name) => (name || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    return !!simplify(a) && simplify(a) == simplify(b);
  }

  /**
   * Replacements are configured by species key (dwarf), and by species and subspecies key (human-nordlander)
   */
  async _getReplacementKeys()
  {
    let key = this.data.species.system.key;
    let parent = await this.data.species.system.subspeciesOf?.document;
    return parent ? [parent.system.key, `${parent.system.key}-${key}`] : [key];
  }

  /**
   * Find the T1 items of the careers that can replace the given career for this species
   *
   * @param {String} careerName Name of the career being replaced
   */
  async findReplacements(careerName)
  {
    let names = (await this._getReplacementKeys()).flatMap(key =>
      Object.entries(game.wfrp4e.config.speciesCareerReplacements[key] || {})
        .filter(([career]) => this._isSameCareer(career, careerName))
        .flatMap(([, replacements]) => replacements));

    let replacements = [];
    for (let name of names)
    {
      // A replacement is optional, so a missing one shouldn't prevent the rolled career from being used
      let career = await this._findT1Career(name);
      if (career)
        replacements.push(career);
      else
        console.warn(`WFRP4e | Replacement career "${name}" for "${careerName}" could not be found`);
    }
    return replacements;
  }

  async _findT1Career(careerName)
  {
    return (await this.data.careers).find(c => c.system.level.value == 1 && this._isSameCareer(c.system.careergroup.value, careerName));
  }
      
    /**
   * Given a career name, find the T1 item for that career
   * "Witch Hunter" -> Interrogator Item
   *
   * @param {String} careerName Name of career to be posted
   */
    async findT1Careers(careerNames) {

        if (typeof careerNames == "string")
          careerNames = [careerNames];
    
        // Find the tier 1 rank that corresponds with each career name
        let careersFound = (await Promise.all(careerNames.map(name => this._findT1Career(name)))).filter(c => c);
    
        if (careerNames.length != careersFound.length)
          throw this.error("CareerItems", {num : careerNames.length - careersFound.length, careers : careerNames.toString()})
        return careersFound;
    }

    _computeXP()
    {
      if (!this.data.manuallyAdded.includes(this.data.selected) && (!this.data.manuallyChosen || this.data.careerChoices.concat(this.data.replacements).find(i => i._id == this.data.selected)))
      {
        return this.data.xp;
      }
      else 
      {
        return 0;
      }
    }
    

    static async _onRollCareer(ev, target)
    {
        this.data.step++;

        // First step, roll 1 career
        if (this.data.step == 1) {
          this.data.xp = 50;
          await this.addCareerChoice();
          // QoL: Upon the first career roll, automatically set the selected career to it
          this.data.selected = this.data.careerChoices[0]._id;
        }
        // Second step, Roll 2 more careers
        if (this.data.step == 2) {
          this.data.xp = 25;
          // Reroll any duplicate of the first career, or of each other
          await this.addCareerChoice(2, {unique: true});
        }
        // Third step, keep rolling careers
        if (this.data.step >= 3) {
          this.data.xp = 0;
          await this.addCareerChoice();
        }
    }

    static async _onChooseCareer(ev, target)
    {
        let id = target.dataset.id;
        // Second click of a double-click: don't re-render, the dblclick listener opens the sheet
        if (ev.detail > 1 && this.data.manuallyChosen == id)
        {
            return;
        }
        // let career = await fromUuid(uuid);
        this.data.manuallyChosen = id;
        let careerName = this._getCareerName((await this.data.table).results.get(id));
        let t1Career = (await this.findT1Careers(careerName))[0];

        this.data.selected = t1Career?._id;

        // // If chosen a species you rolled, don't consider it chosen
        // if (uuid == this.data.rolled)
        // {
        //     delete this.data.chosen;
        //     this.render({force: true});
        //     return;
        // }


        if (!t1Career)
        {
            throw this.error("CareerItem", {career: careerName});
        }
        else 
        {
            this.render({force: true});
        }
    }

    static async _onSelectCareer(ev, target)
    {
        if (ev.detail > 1 && this.data.selected == target.dataset.id)
        {
            return;
        }
        this.data.selected = target.dataset.id;
        this.data.manuallyChosen = null;
        this.render({force: true});
    }


    async _onDropItem(data, ev)
    {
        let item = await Item.implementation.fromDropData(data);
        if (item?.type == "career")
        {
          let t1Career = (await this.findT1Careers(item.system.careergroup.value))[0];
          this.data.careerChoices = this.data.careerChoices.concat(t1Career);
          this.data.selected = t1Career._id;
          this.data.manuallyAdded.push(t1Career._id);
          this.render({force: true})
        }
    }
}





