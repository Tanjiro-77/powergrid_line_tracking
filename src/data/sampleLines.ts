import { parseKmlString } from '@/src/parsers/kmlParser';
import { ParsedLineData } from '@/src/types/grid';

/**
 * Built-in realistic Indian EHV sample lines near Meerut / Muzaffarnagar (UP)
 * generated as authentic Google Earth KML documents (including HTML tables,
 * ExtendedData, aabbggrr LineStyle colors, Folders, and Substation Polygons)
 * so they exercise the exact same parser pipeline as real field files.
 */

const SAMPLE_765KV_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>765kV S/C Meerut - Bhiwani (Sample)</name>
    <Style id="line765">
      <LineStyle>
        <color>ff2626dc</color>
        <width>5</width>
      </LineStyle>
    </Style>
    <Style id="ssPoly">
      <LineStyle><color>ff2626dc</color><width>3</width></LineStyle>
      <PolyStyle><color>552626dc</color></PolyStyle>
    </Style>
    <Folder>
      <name>Substations</name>
      <Placemark>
        <name>765/400kV Meerut S/S Boundary</name>
        <styleUrl>#ssPoly</styleUrl>
        <Polygon>
          <outerBoundaryIs>
            <LinearRing>
              <coordinates>
                77.7212,29.0762,226 77.7268,29.0762,226 77.7268,29.0715,226 77.7212,29.0715,226 77.7212,29.0762,226
              </coordinates>
            </LinearRing>
          </outerBoundaryIs>
        </Polygon>
      </Placemark>
      <Placemark>
        <name>Meerut 765kV Gantry</name>
        <description><![CDATA[
          <table>
            <tr><td>Loc No.</td><td>SS-1/0</td></tr>
            <tr><td>Tower Type</td><td>Gantry</td></tr>
            <tr><td>Extension</td><td>+0 m</td></tr>
            <tr><td>Foundation</td><td>Normal Dry</td></tr>
            <tr><td>Substation End</td><td>Meerut 765/400kV S/S</td></tr>
            <tr><td>RL</td><td>226.4 m</td></tr>
          </table>
        ]]></description>
        <Point><coordinates>77.7224,29.0740,226.4</coordinates></Point>
      </Placemark>
    </Folder>
    <Folder>
      <name>Line Path</name>
      <Placemark>
        <name>765kV S/C Meerut - Bhiwani Line</name>
        <styleUrl>#line765</styleUrl>
        <LineString>
          <coordinates>
            77.7224,29.0740,226 77.7190,29.0752,226 77.7142,29.0766,225 77.7094,29.0781,225 77.7045,29.0795,224 77.6998,29.0810,224 77.6950,29.0825,223 77.6901,29.0842,223 77.6852,29.0858,223 77.6805,29.0871,224 77.6756,29.0884,224 77.6708,29.0897,225 77.6660,29.0910,225 77.6612,29.0924,226 77.6563,29.0939,226
          </coordinates>
        </LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>Towers</name>
      <Placemark>
        <name>Loc 1/0</name>
        <ExtendedData>
          <Data name="Loc No."><value>1/0</value></Data>
          <Data name="Tower Type"><value>DD (Dead End)</value></Data>
          <Data name="Extension"><value>+3 m</value></Data>
          <Data name="Deviation Angle"><value>18° 20'</value></Data>
          <Data name="Foundation"><value>Wet / DFR</value></Data>
          <Data name="Crossings"><value>None</value></Data>
        </ExtendedData>
        <Point><coordinates>77.7190,29.0752,226</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 2/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>2/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+0 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr><tr><td>Crossings</td><td>Village Approach Road</td></tr></table>]]></description>
        <Point><coordinates>77.7142,29.0766,225</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 3/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>3/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+6 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr><tr><td>Crossings</td><td>132kV State Line Crossing</td></tr></table>]]></description>
        <Point><coordinates>77.7094,29.0781,225</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 4/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>4/0</td></tr><tr><td>Tower Type</td><td>DB (Angle 0-15°)</td></tr><tr><td>Extension</td><td>+9 m</td></tr><tr><td>Deviation Angle</td><td>8° 45'</td></tr><tr><td>Foundation</td><td>PS (Partially Submerged)</td></tr><tr><td>Crossings</td><td>NH-58 / Delhi-Dehradun Highway</td></tr></table>]]></description>
        <Point><coordinates>77.7045,29.0795,224</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 5/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>5/0</td></tr><tr><td>Tower Type</td><td>DC (Angle 15-30°)</td></tr><tr><td>Extension</td><td>+12 m</td></tr><tr><td>Deviation Angle</td><td>16° 10'</td></tr><tr><td>Foundation</td><td>Wet</td></tr><tr><td>Crossings</td><td>Northern Railway Electrified Track</td></tr></table>]]></description>
        <Point><coordinates>77.6998,29.0810,224</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 6/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>6/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+3 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr><tr><td>Crossings</td><td>Agricultural Fields</td></tr></table>]]></description>
        <Point><coordinates>77.6950,29.0825,223</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 7/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>7/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+6 m</td></tr><tr><td>Foundation</td><td>BC (Black Cotton)</td></tr><tr><td>Crossings</td><td>Irrigation Canal</td></tr></table>]]></description>
        <Point><coordinates>77.6901,29.0842,223</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 8/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>8/0</td></tr><tr><td>Tower Type</td><td>DB (Angle 0-15°)</td></tr><tr><td>Extension</td><td>+9 m</td></tr><tr><td>Deviation Angle</td><td>11° 30'</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr><tr><td>Crossings</td><td>400kV Power Line Crossing</td></tr></table>]]></description>
        <Point><coordinates>77.6852,29.0858,223</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 9/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>9/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+0 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr></table>]]></description>
        <Point><coordinates>77.6805,29.0871,224</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 10/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>10/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+3 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr></table>]]></description>
        <Point><coordinates>77.6756,29.0884,224</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 10/1</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>10/1</td></tr><tr><td>Tower Type</td><td>DD (Transposition)</td></tr><tr><td>Extension</td><td>+15 m</td></tr><tr><td>Deviation Angle</td><td>24° 05'</td></tr><tr><td>Foundation</td><td>FS (Fully Submerged)</td></tr><tr><td>Crossings</td><td>SH-14 &amp; Social Forestry Belt</td></tr></table>]]></description>
        <Point><coordinates>77.6708,29.0897,225</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 11/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>11/0</td></tr><tr><td>Tower Type</td><td>DA (Suspension)</td></tr><tr><td>Extension</td><td>+0 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr></table>]]></description>
        <Point><coordinates>77.6660,29.0910,225</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 12/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>12/0</td></tr><tr><td>Tower Type</td><td>DC (Tension)</td></tr><tr><td>Extension</td><td>+6 m</td></tr><tr><td>Deviation Angle</td><td>21° 40'</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr><tr><td>Crossings</td><td>Hindon Feeder Nallah</td></tr></table>]]></description>
        <Point><coordinates>77.6612,29.0924,226</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 13/0</name>
        <description><![CDATA[<table><tr><td>Loc No.</td><td>13/0</td></tr><tr><td>Tower Type</td><td>DD (Section)</td></tr><tr><td>Extension</td><td>+9 m</td></tr><tr><td>Foundation</td><td>Normal Dry</td></tr></table>]]></description>
        <Point><coordinates>77.6563,29.0939,226</coordinates></Point>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

const SAMPLE_400KV_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>400kV D/C Meerut - Muzaffarnagar (Sample)</name>
    <Style id="line400">
      <LineStyle>
        <color>ffc78402</color>
        <width>4</width>
      </LineStyle>
    </Style>
    <Folder>
      <name>Line Path</name>
      <Placemark>
        <name>400kV D/C Corridor</name>
        <styleUrl>#line400</styleUrl>
        <LineString>
          <coordinates>
            77.7245,29.0755,226 77.7262,29.0802,227 77.7280,29.0848,228 77.7295,29.0896,229 77.7310,29.0942,230 77.7324,29.0989,231 77.7338,29.1036,231 77.7354,29.1082,232 77.7368,29.1130,232 77.7382,29.1178,233 77.7396,29.1225,233 77.7410,29.1271,234 77.7422,29.1318,234
          </coordinates>
        </LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>Towers</name>
      <Placemark>
        <name>Loc AP-1</name>
        <ExtendedData>
          <SimpleData name="Loc No.">AP-1</SimpleData>
          <SimpleData name="Tower Type">DD (Gantry Takeoff)</SimpleData>
          <SimpleData name="Extension">+0 m</SimpleData>
          <SimpleData name="Foundation">Normal Dry</SimpleData>
          <SimpleData name="Substation End">Meerut 400kV Switchyard</SimpleData>
        </ExtendedData>
        <Point><coordinates>77.7245,29.0755,226</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 1</name>
        <description><![CDATA[<b>Loc No.:</b> 1<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +3 m<br/><b>Foundation:</b> Normal Dry<br/><b>Crossings:</b> Sugar Mill Road]]></description>
        <Point><coordinates>77.7262,29.0802,227</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 2</name>
        <description><![CDATA[<b>Loc No.:</b> 2<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +6 m<br/><b>Foundation:</b> Wet<br/><b>Crossings:</b> Mango Orchard / RoW Watch]]></description>
        <Point><coordinates>77.7280,29.0848,228</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 3</name>
        <description><![CDATA[<b>Loc No.:</b> 3<br/><b>Tower Type:</b> DB (Angle 2-15°)<br/><b>Extension:</b> +9 m<br/><b>Deviation Angle:</b> 9° 12'<br/><b>Foundation:</b> PS<br/><b>Crossings:</b> Upper Ganga Canal Minor]]></description>
        <Point><coordinates>77.7295,29.0896,229</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 4</name>
        <description><![CDATA[<b>Loc No.:</b> 4<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +0 m<br/><b>Foundation:</b> Normal Dry]]></description>
        <Point><coordinates>77.7310,29.0942,230</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 5</name>
        <description><![CDATA[<b>Loc No.:</b> 5<br/><b>Tower Type:</b> DC (Tension)<br/><b>Extension:</b> +12 m<br/><b>Deviation Angle:</b> 19° 45'<br/><b>Foundation:</b> Pile<br/><b>Crossings:</b> NH-334 Bypass &amp; 220kV Line]]></description>
        <Point><coordinates>77.7324,29.0989,231</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 6</name>
        <description><![CDATA[<b>Loc No.:</b> 6<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +0 m<br/><b>Foundation:</b> Normal Dry]]></description>
        <Point><coordinates>77.7338,29.1036,231</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 7</name>
        <description><![CDATA[<b>Loc No.:</b> 7<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +3 m<br/><b>Foundation:</b> Normal Dry]]></description>
        <Point><coordinates>77.7354,29.1082,232</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 8</name>
        <description><![CDATA[<b>Loc No.:</b> 8<br/><b>Tower Type:</b> DB (Angle 2-15°)<br/><b>Extension:</b> +6 m<br/><b>Deviation Angle:</b> 6° 30'<br/><b>Foundation:</b> Normal Dry<br/><b>Crossings:</b> Village Abadi Periphery]]></description>
        <Point><coordinates>77.7368,29.1130,232</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 9</name>
        <description><![CDATA[<b>Loc No.:</b> 9<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +0 m<br/><b>Foundation:</b> Normal Dry]]></description>
        <Point><coordinates>77.7382,29.1178,233</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 10</name>
        <description><![CDATA[<b>Loc No.:</b> 10<br/><b>Tower Type:</b> DC (Tension)<br/><b>Extension:</b> +18 m<br/><b>Deviation Angle:</b> 27° 15'<br/><b>Foundation:</b> Rocky / Hard<br/><b>Crossings:</b> State Railway Crossing]]></description>
        <Point><coordinates>77.7396,29.1225,233</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 11</name>
        <description><![CDATA[<b>Loc No.:</b> 11<br/><b>Tower Type:</b> DA (Suspension)<br/><b>Extension:</b> +3 m<br/><b>Foundation:</b> Normal Dry]]></description>
        <Point><coordinates>77.7410,29.1271,234</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>Loc 12</name>
        <description><![CDATA[<b>Loc No.:</b> 12<br/><b>Tower Type:</b> DD (Dead End)<br/><b>Extension:</b> +0 m<br/><b>Foundation:</b> Normal Dry<br/><b>Substation End:</b> Daurala / Muzaffarnagar End]]></description>
        <Point><coordinates>77.7422,29.1318,234</coordinates></Point>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

export function getSampleLines(): ParsedLineData[] {
  const line765 = parseKmlString(SAMPLE_765KV_KML, '765kV_SC_Meerut_Bhiwani_Sample.kml', {
    existingVoltageCounts: { '765kV': 0 },
  });
  line765.endAName = 'Meerut 765/400kV S/S';
  line765.endBName = 'Bhiwani End (Sample)';

  const line400 = parseKmlString(SAMPLE_400KV_KML, '400kV_DC_Meerut_Muzaffarnagar_Sample.kml', {
    existingVoltageCounts: { '400kV': 0 },
  });
  line400.endAName = 'Meerut 400kV Switchyard';
  line400.endBName = 'Muzaffarnagar End (Sample)';

  return [line765, line400];
}
