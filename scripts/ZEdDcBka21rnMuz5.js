let initiativeSetting = game.settings.get("wfrp4e", "editionSettings").initiative;

switch (initiativeSetting) {
  case "4e":
    args.initiative += "+10"
    break;

  case "5e":
    args.initiative += "+1"
    break;

  case "4eSL":
    args.initiative += "+1"
    break;

  case "4eD10":
    args.initiative += "+10"
    break;

  case "4eD10Agi":
    args.initiative += "+1"
    break;
}