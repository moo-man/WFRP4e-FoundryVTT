export class AttributesStage extends BaseCharacterCreationStage
{
    static DEFAULT_OPTIONS = 
        {
            tag: "form",
            classes : ["attributes", "wfrp4e"],
            window : {
                title : "WH.CharacterCreation.Stage",
                contentClasses : ["standard-form"],
                frame: false,
                positioned: false
            },
            position : {
            },
            actions : {
              rollCharacteristics: this._onRollCharacteristics,
              swapCharacteristics: this._onSwapCharacteristics,
              allocateCharacteristics: this._onAllocateCharacteristics
            },
            dragDrop: [{ dragSelector: ".char-drag", dropSelector: ".char-value" }]

        };

    static PARTS = {
        attributes : {template : "systems/wfrp4e/templates/apps/chargen/v2/stages/attributes.hbs"},
        result : {
          template : "systems/wfrp4e/templates/apps/chargen/v2/stage-result.hbs"
        }
    };

    handleStageArgs({species, career})
    {
        this.data.species = new Item.implementation(species);
        this.data.career = new Item.implementation(career);
        this.data.characteristics = {};
        let speciesCharacteristics = this.data.species.system.characteristics;
        for(let c in this.data.species.system.characteristics)
        {
          this.data.characteristics[c] = {
            roll: null,
            formula: `${speciesCharacteristics[c].formula}`,
            base:  speciesCharacteristics[c].base,
            allocated: 0,
          }
        }
        this.data.rolled = false;
        this.data.swapping = false;
        this.data.rerolled = false;
        this.data.allocating = false;
        this.data.allocated = 0;
        this.data.meta = {
          extra: this.data.species.system.extra,
          available: this.data.species.system.extra,
          fate: {
            species: this.data.species.system.fate,
            allocated: 0
          },
          resilience: {
            species: this.data.species.system.resilience,
            allocated: 0
          }
        }

        this.data.advances = Object.keys(this.data.career.system.characteristics).reduce((obj, c) => {
          if (this.data.career.system.characteristics[c])
          {
            obj[c] = 0
          }
          return obj;
        }, {})
    }

    async getStageResults(formData) 
    {
        await super.getStageResults(formData);
        let result = {
          system: {
            characteristics: {
              
            },
            status: {
              fate: {},
              resilience: {}
            },
            details: {
              experience: {total: this._computeXP()}
            }
          },
        }

        for(let c in this.data.characteristics)
        {
          result.system.characteristics[c] = {
            initial: this.data.characteristics[c].total,
            advances: this.data.advances[c] || 0
          }
        }

        result.system.status.fate.value = this.data.meta.fate.allocated;
        result.system.status.resilience.value = this.data.meta.resilience.allocated;

        return result;
    }

    static TIER_ICONS = {1: "✠", 2: "♟", 3: "♜", 4: "♛", 5: "♚"};

    async _prepareContext(options)
    {
        let context = await super._prepareContext(options);
        this.computeCharacteristics();
        this.computeMetacurrencies();
        if (!this.data.advanceTiers)
        {
            this.data.advanceTiers = await this._computeAdvanceTiers();
        }
        context.advanceTiers = this.data.advanceTiers;
        return context;
    }

    /**
     * Advance scheme of the career group: for each characteristic, the lowest career level that advances it
     */
    async _computeAdvanceTiers()
    {
        let group = this.data.career.system.careergroup.value;
        // Index entries may lack nested fields, so load the (few) full career documents of this group
        let entries = (await warhammer.utility.findAllItems("career", null, true, ["system.careergroup.value", "system.level.value"]))
            .filter(c => c.system?.careergroup?.value == group);
        let byLevel = {};
        for (let entry of entries)
        {
            byLevel[entry.system.level.value] ??= entry;
        }
        let careers = (await Promise.all(Object.values(byLevel).map(e => fromUuid(e.uuid)))).filter(c => c);
        careers.push(this.data.career);

        let tiers = {};
        for (let career of careers.sort((a, b) => a.system.level.value - b.system.level.value))
        {
            for (let c in career.system.characteristics)
            {
                if (career.system.characteristics[c] && !tiers[c])
                {
                    let tier = Number(career.system.level.value) || 1;
                    tiers[c] = {tier, icon: this.constructor.TIER_ICONS[tier]};
                }
            }
        }
        return tiers;
    }

    async _preparePartContext(partId, context, options) {
      await super._preparePartContext(partId, context, options);
      if (partId == "result")
      {
        context.xp = this._computeXP();
      }
      return context;
    }

    
    async validateSubmit()
    {
        await super.validateSubmit();
        if (!this.data.rolled && !this.data.allocating)
        {
            throw this.error("NotRolled");
        }
        if (this.data.overallocated)
        {
            throw this.error("Overallocated");
        }
        if (this.data.allocating && this.data.allocated < 100)
        {
            throw this.error("Underallocated", {allocated: this.data.allocated});
        }
        if (Object.values(this.data.characteristics).some(c => c.invalid))
        {
            throw this.error("AllocationInvalid");
        }
        if (this.data.meta.available < 0)
        {
            throw this.error("MetaInvalid");
        }
        if (this.data.meta.available > 0)
        {
            throw this.error("MetaNotAllocated", {available: this.data.meta.available});
        }
        let advances = Object.values(this.data.advances).reduce((a, b) => a + b, 0);
        if (advances > 5)
        {
          throw this.error("AdvancesInvalid");
        }
        if (advances < 5)
        {
          throw this.error("AdvancesNotAllocated", {advances});
        }
    }

    _computeXP()
    {
      let xp;
      if (this.data.rolled)
      {
        xp = 50;
      }
      if (this.data.swapping)
      {
        xp = 25;
      }
      if (this.data.rerolled || this.data.allocating)
      {
        xp = 0;
      }
      return xp;
    }


    computeCharacteristics()
    {
      if (this.data.rolled)
      {
        for(let c in this.data.characteristics)
        {
          this.data.characteristics[c].total = this.data.characteristics[c].roll + this.data.characteristics[c].base
        }
      }
      if (this.data.allocating)
      {
        for(let c in this.data.characteristics)
        {
          this.data.characteristics[c].total = this.data.characteristics[c].allocated + this.data.characteristics[c].base
        }
      }
    }

    computeMetacurrencies()
    {
        this.data.meta.fate.total = this.data.meta.fate.species + this.data.meta.fate.allocated;
        this.data.meta.resilience.total = this.data.meta.resilience.species + this.data.meta.resilience.allocated;
    }

    static async _onRollCharacteristics(ev, target)
    {
      if (this.data.rolled)
      {
        this.data.rerolled = true;
        await this.updateMessage("RerolledCharacteristics")
      }
      else 
      {
        this.data.rolled = true;
        await this.updateMessage("RolledCharacteristics")
      }
      for(let c in this.data.characteristics)
      {
        this.data.characteristics[c].roll = (await new Roll(`${this.data.characteristics[c].formula}`).roll()).total;
        this.data.characteristics[c].original = this.data.characteristics[c].roll;
      }

      this.data.allocating = false;
      this.data.swapping = false;

      this.updateMessage(undefined, undefined, `
      <div class="flexcol" style="text-align: center">
        <div class="flexrow">
          <div>
            ${Object.keys(this.data.characteristics)
              .map(i => game.wfrp4e.config.characteristicsAbbrev[i])
              .join("</div><div>")
            }
          </div>
        </div>
        <div class="flexrow">
          <div>
          ${Object.values(this.data.characteristics)
            .map(i => i.roll + i.base)
            .join("</div><div>")
          }
          </div>
        </div>
      </div>
      `)

      this.render({force: true})
    }

    static async _onSwapCharacteristics(ev, target)
    {
      if (this.data.swapping)
      {
        for(let c in this.data.characteristics)
        {
          this.data.characteristics[c].roll = this.data.characteristics[c].original;
        }
        this.data.swapping = false;
        this.render({force: true});
        return;
      }
      this.data.swapping = true;
      this.data.allocating = false;
      this.render({force: true})
    }


    static async _onAllocateCharacteristics(ev, target)
    {
      this.data.allocating = true;
      this.data.swapping = false;
      this.updateMessage("AllocateCharacteristics");
      this.render({force: true})
    }

    _onDragStart(ev)
    {
      ev.dataTransfer.setData("text/plain", JSON.stringify({type: "Characteristic", key: ev.target.dataset.key}));
    }

    async _onDropCharacteristic(dropData, ev)
    {
      let swap1 = dropData.key;
      let swap2 = ev.target.dataset.key;

      if (this.data.characteristics[swap1].formula != this.data.characteristics[swap2].formula)
      {
        return this.showError("SwapFormula");
      }

      let value1 = this.data.characteristics[swap1].roll;
      let value2 = this.data.characteristics[swap2].roll;

      this.data.characteristics[swap2].roll = value1;
      this.data.characteristics[swap1].roll = value2;

      this.updateMessage("SwappedCharacteristics", {ch1 : game.wfrp4e.config.characteristics[swap1], ch2: game.wfrp4e.config.characteristics[swap2]})


      this.render({force: true})
    }

    _addEventListeners()
    {
      this.element.querySelectorAll("[data-allocate]").forEach(el => {
        el.addEventListener("focusin", (ev) => ev.target.select())
        el.addEventListener("change", (ev) => {
          let value = Math.max(0, Number(ev.target.value));
          this.data.characteristics[ev.target.dataset.allocate].allocated = value;
          this.data.characteristics[ev.target.dataset.allocate].invalid = (value > 18 || value < 4);
          this.data.allocated = Object.values(this.data.characteristics).reduce((sum, c) => sum + c.allocated, 0);
          this.data.overallocated = this.data.allocated > 100;
          this.render({force: true});
        })
      })

      this.element.querySelectorAll("[data-meta]").forEach(el => {
        el.addEventListener("focusin", (ev) => ev.target.select())
        el.addEventListener("change", (ev) => {
          let value = Math.max(0, Number(ev.target.value));
          this.data.meta[ev.target.dataset.meta].allocated = value;
          this.data.meta.available = this.data.meta.extra - (this.data.meta.fate.allocated + this.data.meta.resilience.allocated)
          this.render({force: true});
        })
      })

      this.element.querySelectorAll("[data-advance]").forEach(el => {
        el.addEventListener("focusin", (ev) => ev.target.select())
        el.addEventListener("change", (ev) => {
          let value = Math.max(0, Number(ev.target.value));
          this.data.advances[ev.target.dataset.advance] = value;
          this.render({force: true});
        })
      })
    }

}